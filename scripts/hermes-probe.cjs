const feeds = {
  SOLUSD:
    "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  DOGEUSD:
    "dcef50dd0a4cd2dcc17e45df1676dcb336a11a61c69df7a0299b0150c672d25c"
};

async function main() {

  console.log("=== HERMES ISOLATED PROBE ===");

  const key = process.env.PYTH_API_KEY?.trim();

  if (!key) {
    console.log("CREDENTIAL=NOT_AVAILABLE");
    console.log("HERMES_PROBE=REVIEW_REQUIRED");
    return;
  }

  console.log("CREDENTIAL=AVAILABLE");

  const close = Math.floor(Date.now()/1000)-600;

  let binaryPass = 0;
  let historicalPass = 0;

  for (const [market,feed] of Object.entries(feeds)) {

    for (const mode of ["LATEST","HISTORICAL"]) {

      const label = market+"_"+mode;

      const url = new URL(
        "https://pyth.dourolabs.app/hermes/v2/updates/price/"+
        (mode==="LATEST" ? "latest" : close)
      );

      url.searchParams.append("ids[]",feed);
      url.searchParams.set("parsed","true");
      url.searchParams.set("encoding","hex");
      url.searchParams.set("channel","fixed_rate@1000ms");

      try {

        const res = await fetch(url,{
          headers:{
            Authorization:`Bearer ${key}`,
            Accept:"application/json"
          },
          redirect:"error",
          cache:"no-store",
          signal:AbortSignal.timeout(8000)
        });

        console.log(label+"_HTTP="+res.status);

        if (!res.ok) continue;

        const d = await res.json();

        const feedOk =
          Array.isArray(d.parsed) &&
          d.parsed.length===1 &&
          typeof d.parsed[0].id==="string" &&
          d.parsed[0].id.replace(/^0x/,"")
            .toLowerCase()===feed;

        const binaryOk =
          d.binary?.encoding==="hex" &&
          Array.isArray(d.binary?.data) &&
          d.binary.data.length>0 &&
          d.binary.data.every(x=>
            typeof x==="string" &&
            /^(?:[0-9a-fA-F]{2})+$/.test(x)
          );

        console.log(label+"_FEED="+feedOk);
        console.log(label+"_BINARY="+binaryOk);

        if (feedOk && binaryOk) {
          binaryPass++;

          if (mode==="HISTORICAL") {
            const p=d.parsed[0].price;
            const t=p?.publish_time;

            const valid=
              Number.isSafeInteger(t) &&
              t>=close && t<=close+60 &&
              p.expo===-8 &&
              BigInt(p.price)>0n;

            console.log(label+"_TIME_PRICE="+valid);

            if(valid) historicalPass++;
          }
        }

      } catch(err) {

        console.log(label+"_ERROR_TYPE="+err.name);

      }
    }
  }

  console.log("BINARY_RESPONSES="+binaryPass+"/4");
  console.log("HISTORICAL_CANDIDATES="+historicalPass+"/2");
  console.log("CRYPTOGRAPHIC_VERIFICATION=NO");
  console.log("API_KEY_EXPOSED=NO");
  console.log("HERMES_PROBE=COMPLETE");

}

main().catch(err=>{
  console.log("ERROR_TYPE="+err.name);
  process.exitCode=1;
});
