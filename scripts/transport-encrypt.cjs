const assert=require("node:assert/strict");
const crypto=require("node:crypto");

const CONTEXT=
  "MEMEDICTIONS_RC518_DEVNET_TRANSPORT_V1";

function encryptTransport(
  payload,publicKey,metadata
){

  assert(Buffer.isBuffer(payload));

  assert(payload.length>0 &&
    payload.length<=65536);

  assert(metadata.market==="SOLUSD" ||
    metadata.market==="DOGEUSD");

  assert(
    typeof metadata.close==="string" &&
    /^[0-9]{1,20}$/.test(metadata.close)
  );

  const publicIdentity=
    crypto.createPublicKey(publicKey);

  assert.equal(
    publicIdentity.asymmetricKeyType,
    "rsa"
  );

  assert.equal(
    publicIdentity.asymmetricKeyDetails
      .modulusLength,
    3072
  );

  const fingerprint=
    crypto.createHash("sha256")
      .update(publicIdentity.export({
        type:"spki",
        format:"der"
      }))
      .digest("hex");

  const aad=Buffer.from(JSON.stringify({
    context:CONTEXT,
    network:"devnet",
    market:metadata.market,
    close:metadata.close,
    fingerprint
  }));

  const key=crypto.randomBytes(32);
  const iv=crypto.randomBytes(12);

  try{

    const cipher=crypto.createCipheriv(
      "aes-256-gcm",key,iv
    );

    cipher.setAAD(aad);

    const ciphertext=Buffer.concat([
      cipher.update(payload),
      cipher.final()
    ]);

    const tag=cipher.getAuthTag();

    const wrappedKey=crypto.publicEncrypt({
      key:publicIdentity,
      padding:crypto.constants
        .RSA_PKCS1_OAEP_PADDING,
      oaepHash:"sha256"
    },key);

    return {
      version:1,
      algorithm:"RSA-OAEP-3072-SHA256+AES-256-GCM",
      fingerprint,
      aad:aad.toString("base64"),
      iv:iv.toString("base64"),
      tag:tag.toString("base64"),
      wrappedKey:wrappedKey.toString("base64"),
      ciphertext:ciphertext.toString("base64")
    };

  }finally{
    key.fill(0);
  }
}

module.exports={encryptTransport,CONTEXT};
