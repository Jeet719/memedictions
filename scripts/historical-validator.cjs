const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const FEEDS = Object.freeze({
  SOLUSD:
    "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  DOGEUSD:
    "dcef50dd0a4cd2dcc17e45df1676dcb336a11a61c69df7a0299b0150c672d25c"
});

function validateMessage(m, market, close, now) {

  assert(Object.hasOwn(FEEDS,market),"INVALID_MARKET");

  assert(typeof close==="bigint");
  assert(typeof now==="bigint");

  assert(close>0n && now>=close,"INVALID_CLOCK");

  assert(Buffer.isBuffer(m.feedId));
  assert.equal(m.feedId.toString("hex"),FEEDS[market],
    "FEED_MISMATCH");

  const price=BigInt(m.price.toString());
  const conf=BigInt(m.confidence.toString());
  const publish=BigInt(m.publishTime.toString());
  const previous=BigInt(m.prevPublishTime.toString());

  assert(price>0n && price<=9223372036854775807n,
    "INVALID_PRICE");

  assert(conf>=0n && conf<=18446744073709551615n,
    "INVALID_CONFIDENCE");

  assert.equal(m.exponent,-8,"INVALID_EXPONENT");

  assert(conf*100n<=price*2n,
    "CONFIDENCE_LIMIT_EXCEEDED");

  assert(previous>0n && previous<close,
    "INVALID_PREVIOUS_PUBLISH_TIME");

  assert(publish>=close && publish<=now,
    "INVALID_PUBLISH_TIME");

  assert(publish-close<=60n,
    "CLOSING_DELAY_EXCEEDED");

  assert(now-close<604800n,
    "RECOVERY_WINDOW_EXPIRED");

  return {
    market,
    feedId:FEEDS[market],
    rawPrice:price.toString(),
    confidence:conf.toString(),
    exponent:-8,
    previousPublishTime:previous.toString(),
    publishTime:publish.toString(),
    close:close.toString(),
    closingDelay:(publish-close).toString(),
    candidateValidated:true,
    cryptographicallyVerified:false,
    settlementAuthorized:false
  };
}

function validateBinary(hex,market,close,now,sdk){

  assert(typeof hex==="string");

  assert(hex.length<=131072,"PAYLOAD_TOO_LARGE");

  assert(/^(?:[0-9a-fA-F]{2})+$/.test(hex),
    "INVALID_HEX");

  const bytes=Buffer.from(hex,"hex");

  assert(sdk.isAccumulatorUpdateData(bytes),
    "INVALID_ACCUMULATOR");

  const accumulator=sdk.parseAccumulatorUpdateData(bytes);

  assert(Buffer.isBuffer(accumulator.vaa));
  assert(accumulator.vaa.length>0);

  assert(Array.isArray(accumulator.updates));
  assert(accumulator.updates.length>0);
  assert(accumulator.updates.length<=64);

  const matches=[];

  for(const update of accumulator.updates){

    assert(Buffer.isBuffer(update.message));

    const message=sdk.parsePriceFeedMessage(
      update.message
    );

    if(message.feedId.toString("hex")===FEEDS[market]){
      matches.push(message);
    }
  }

  assert.equal(matches.length,1,
    "AMBIGUOUS_OR_MISSING_FEED");

  const result=validateMessage(
    matches[0],market,close,now
  );

  return {
    ...result,
    payloadSha256:crypto.createHash("sha256")
      .update(bytes).digest("hex"),
    vaaBytes:accumulator.vaa.length,
    updateCount:accumulator.updates.length
  };
}

module.exports={
  FEEDS,
  validateMessage,
  validateBinary
};
