const assert=require("node:assert/strict");

function loadCrypto(resolveFrom){

  const load=name=>require(
    require.resolve(name,{
      paths:[resolveFrom]
    })
  );

  const {secp256k1}=load(
    "@noble/curves/secp256k1"
  );

  const {keccak_256}=load(
    "@noble/hashes/sha3"
  );

  assert.equal(
    typeof secp256k1.Signature.fromCompact,
    "function"
  );

  assert.equal(typeof keccak_256,"function");

  const hash=bytes=>Buffer.from(
    keccak_256(bytes)
  );

  function recoverAddress(signature,recovery,digest){

    assert.equal(signature.length,64);

    assert(recovery===0 || recovery===1,
      "INVALID_RECOVERY_ID");

    const recovered=secp256k1.Signature
      .fromCompact(signature)
      .addRecoveryBit(recovery)
      .recoverPublicKey(digest);

    const publicKey=Buffer.from(
      recovered.toRawBytes(false)
    );

    assert.equal(publicKey.length,65);
    assert.equal(publicKey[0],4);

    return hash(
      publicKey.subarray(1)
    ).subarray(12);
  }

  return {
    hash,
    recoverAddress,
    secp256k1
  };
}

function decodeGuardianSet(data,expectedIndex){

  assert(Buffer.isBuffer(data));

  assert(data.length>=24);

  const discriminator=Buffer.from(
    "784d4a622253607d","hex"
  );

  assert(data.subarray(0,8)
    .equals(discriminator),
    "GUARDIAN_DISCRIMINATOR_MISMATCH");

  const index=data.readUInt32LE(8);

  assert.equal(index,expectedIndex,
    "GUARDIAN_INDEX_MISMATCH");

  const count=data.readUInt32LE(12);

  assert(count>0 && count<=64,
    "INVALID_GUARDIAN_COUNT");

  const expectedLength=16+20*count+8;

  assert.equal(data.length,expectedLength,
    "GUARDIAN_LENGTH_MISMATCH");

  const keys=[];

  for(let i=0;i<count;i++){

    keys.push(
      data.subarray(
        16+20*i,
        16+20*(i+1)
      )
    );
  }

  assert.equal(
    new Set(keys.map(k=>k.toString("hex"))).size,
    count,
    "DUPLICATE_GUARDIANS"
  );

  const creationTime=data.readUInt32LE(
    16+20*count
  );

  const expirationTime=data.readUInt32LE(
    20+20*count
  );

  return {
    index,
    count,
    keys,
    creationTime,
    expirationTime
  };
}

function verifyVaaSignatures(
  vaa,guardianData,now,crypto
){

  assert(Buffer.isBuffer(vaa));

  assert(vaa.length>=57);

  assert.equal(vaa[0],1,"INVALID_VAA_VERSION");

  const index=vaa.readUInt32BE(1);

  const guardians=decodeGuardianSet(
    guardianData,index
  );

  assert(
    guardians.expirationTime===0 ||
    guardians.expirationTime>now,
    "GUARDIAN_SET_EXPIRED"
  );

  const count=vaa[5];

  assert(count>0 && count<=guardians.count,
    "INVALID_SIGNATURE_COUNT");

  const bodyOffset=6+66*count;

  assert(vaa.length>=bodyOffset+51,
    "TRUNCATED_VAA");

  const body=vaa.subarray(bodyOffset);

  const digest=crypto.hash(
    crypto.hash(body)
  );

  let last=-1;
  let verified=0;

  for(let i=0;i<count;i++){

    const offset=6+i*66;

    const guardianIndex=vaa[offset];

    assert(guardianIndex>last,
      "INVALID_SIGNATURE_ORDER");

    assert(guardianIndex<guardians.count,
      "GUARDIAN_INDEX_OUT_OF_RANGE");

    const signature=vaa.subarray(
      offset+1,offset+65
    );

    const recovery=vaa[offset+65];

    const recovered=crypto.recoverAddress(
      signature,recovery,digest
    );

    assert(
      recovered.equals(
        guardians.keys[guardianIndex]
      ),
      "GUARDIAN_SIGNATURE_MISMATCH"
    );

    last=guardianIndex;
    verified++;
  }

  return {
    guardianSetIndex:index,
    guardianCount:guardians.count,
    signatureCount:count,
    verifiedSignatures:verified,
    allIncludedSignaturesValid:verified===count,
    majorityThreshold:
      Math.floor(guardians.count/2)+1,
    standardTwoThirdsThreshold:
      Math.floor(guardians.count*2/3)+1,
    effectiveOnchainQuorumVerified:false,
    merkleProofVerified:false,
    fullVerification:false,
    settlementAuthorized:false
  };
}

module.exports={
  loadCrypto,
  decodeGuardianSet,
  verifyVaaSignatures
};
