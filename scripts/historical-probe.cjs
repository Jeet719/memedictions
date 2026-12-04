const crypto=require("node:crypto");
const assert=require("node:assert/strict");
const sdk=require("@pythnetwork/price-service-sdk");

const {
  FEEDS,
  validateBinary
}=require("./historical-validator.cjs");

async function main(){

  console.log("=== HISTORICAL BINARY PROBE ===");

  const key=process.env.PYTH_API_KEY?.trim();

  if(!key){
    console.log("CREDENTIAL=NOT_AVAILABLE");
    console.log("HISTORICAL_PROBE=REVIEW_REQUIRED");
    return;
  }

  const close=BigInt(
    Math.floor(Date.now()/1000)-600
  );

  let passed=0;

  for(const [market,feed] of Object.entries(FEEDS)){

    try{

      const url=new URL(
        "https://pyth.dourolabs.app/hermes/v2/updates/price/"
        +close
      );

      url.searchParams.append("ids[]",feed);
      url.searchParams.set("parsed","true");
      url.searchParams.set("encoding","hex");
      url.searchParams.set("channel","fixed_rate@1000ms");

      const response=await fetch(url,{
        headers:{
          Authorization:`Bearer ${key}`,
          Accept:"application/json"
        },
        redirect:"error",
        cache:"no-store",
        signal:AbortSignal.timeout(10000)
      });

      console.log(market+"_HTTP="+response.status);

      if(!response.ok) continue;

      const data=await response.json();

      assert.equal(data.binary?.encoding,"hex");
      assert(Array.isArray(data.binary.data));
      assert.equal(data.binary.data.length,1);

      const hex=data.binary.data[0];

      const candidate=validateBinary(
        hex,
        market,
        close,
        BigInt(Math.floor(Date.now()/1000)),
        sdk
      );

      const parsed=data.parsed;

      assert(Array.isArray(parsed));
      assert.equal(parsed.length,1);

      assert.equal(
        parsed[0].id.replace(/^0x/,"").toLowerCase(),
        feed
      );

      assert.equal(
        String(parsed[0].price.price),
        candidate.rawPrice
      );

      assert.equal(
        String(parsed[0].price.conf),
        candidate.confidence
      );

      assert.equal(
        parsed[0].price.expo,
        candidate.exponent
      );

      assert.equal(
        String(parsed[0].price.publish_time),
        candidate.publishTime
      );

      console.log(
        market+"_CANDIDATE="+
        JSON.stringify(candidate)
      );

      const bytes=Buffer.from(hex,"hex");

      assert(bytes.length<=65536);

      const base64=bytes.toString("base64");

      const chunks=base64.match(/.{1,800}/g);

      console.log(market+"_CHUNKS="+chunks.length);

      chunks.forEach((chunk,i)=>{
        console.log(
          "PYTH_EVIDENCE_"+market+"_"+
          (i+1)+"/"+chunks.length+"="+chunk
        );
      });

      console.log(
        market+"_SHA256="+crypto
          .createHash("sha256")
          .update(bytes).digest("hex")
      );

      console.log(market+"_VALIDATION=PASS");

      passed++;

    }catch(error){

      console.log(market+"_VALIDATION=FAIL");
      console.log(market+"_ERROR_TYPE="+error.name);

    }
  }

  console.log("=== HISTORICAL PROBE SUMMARY ===");
  console.log("BINARY_CANDIDATES="+passed+"/2");
  console.log("CRYPTOGRAPHIC_VERIFICATION=NO");
  console.log("API_KEY_EXPOSED=NO");
  console.log("SETTLEMENT_AUTHORIZED=NO");

  console.log(
    "HISTORICAL_PROBE="+(
      passed===2?"PASS":"REVIEW_REQUIRED"
    )
  );
}

main().catch(error=>{
  console.log("ERROR_TYPE="+error.name);
  process.exitCode=1;
});
