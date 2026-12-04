const assert=require("node:assert/strict");

function hash160(crypto,bytes){

  const digest=crypto.hash(bytes);

  assert.equal(digest.length,32);

  return digest.subarray(0,20);
}

function hashLeaf(crypto,message){

  assert(Buffer.isBuffer(message));

  assert(message.length>0);

  assert(message.length<=65535);

  return hash160(
    crypto,
    Buffer.concat([
      Buffer.from([0]),
      message
    ])
  );
}

function hashNode(crypto,left,right){

  assert(Buffer.isBuffer(left));
  assert(Buffer.isBuffer(right));

  assert.equal(left.length,20);
  assert.equal(right.length,20);

  const ordered=Buffer.compare(left,right)<=0
    ?[left,right]
    :[right,left];

  return hash160(
    crypto,
    Buffer.concat([
      Buffer.from([1]),
      ...ordered
    ])
  );
}

function extractSignedRoot(vaa){

  assert(Buffer.isBuffer(vaa));

  assert(vaa.length>=94);

  assert.equal(vaa[0],1,
    "INVALID_VAA_VERSION");

  const signatureCount=vaa[5];

  assert(signatureCount>0);
  assert(signatureCount<=64);

  const bodyOffset=6+66*signatureCount;

  const payloadOffset=bodyOffset+51;

  assert.equal(
    vaa.length,
    payloadOffset+37,
    "UNEXPECTED_WORMHOLE_PAYLOAD_LENGTH"
  );

  const payload=vaa.subarray(payloadOffset);

  assert.equal(
    payload.subarray(0,4).toString("ascii"),
    "AUWV",
    "INVALID_AUWV_MAGIC"
  );

  assert.equal(payload[4],0,
    "UNSUPPORTED_WORMHOLE_PAYLOAD_TYPE");

  const slot=payload.readBigUInt64BE(5);

  const ringSize=payload.readUInt32BE(13);

  const root=Buffer.from(
    payload.subarray(17,37)
  );

  assert.equal(root.length,20);

  return {
    slot,
    ringSize,
    root
  };
}

function normalizeProof(proof){

  assert(Array.isArray(proof),
    "INVALID_PROOF_FORMAT");

  assert(proof.length<=64,
    "PROOF_TOO_DEEP");

  return proof.map(node=>{

    assert(
      Buffer.isBuffer(node) ||
      node instanceof Uint8Array ||
      Array.isArray(node),
      "INVALID_PROOF_NODE_TYPE"
    );

    assert.equal(node.length,20,
      "INVALID_PROOF_NODE_LENGTH");

    assert(Array.from(node).every(
      v=>Number.isInteger(v) &&
        v>=0 &&
        v<=255
    ),"INVALID_PROOF_NODE_BYTE");

    return Buffer.from(node);
  });
}

function calculateRoot(crypto,message,proof){

  const nodes=normalizeProof(proof);

  let current=hashLeaf(
    crypto,message
  );

  for(const sibling of nodes){

    current=hashNode(
      crypto,current,sibling
    );
  }

  return current;
}

function verifyMerkleInclusion(
  crypto,vaa,message,proof
){

  const signed=extractSignedRoot(vaa);

  const calculated=calculateRoot(
    crypto,message,proof
  );

  assert(
    calculated.equals(signed.root),
    "MERKLE_ROOT_MISMATCH"
  );

  return {
    merkleInclusionVerified:true,
    signedRoot:signed.root.toString("hex"),
    calculatedRoot:calculated.toString("hex"),
    pythSlot:signed.slot.toString(),
    ringSize:signed.ringSize,
    proofDepth:proof.length,
    signaturesVerifiedByThisFunction:false,
    effectiveOnchainQuorumVerified:false,
    fullVerification:false,
    settlementAuthorized:false
  };
}

module.exports={
  hash160,
  hashLeaf,
  hashNode,
  extractSignedRoot,
  normalizeProof,
  calculateRoot,
  verifyMerkleInclusion
};
