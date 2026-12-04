const assert=require("node:assert/strict");

const {
  verifyMerkleInclusion,
  normalizeProof
}=require("./merkle-crypto.cjs");



const {
  loadCrypto,
  decodeGuardianSet,
  verifyVaaSignatures
}=require("./guardian-crypto.cjs");


const crypto=require("node:crypto");

const w=require("@solana/web3.js");
const sdk=require("@pythnetwork/price-service-sdk");
const pyth=require("@pythnetwork/pyth-solana-receiver");

const {
  FEEDS,
  validateBinary
}=require("./historical-validator.cjs");

const GENESIS=
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

const PAYER=new w.PublicKey(
  "HAv78VyWR7syQ6n9t9EGYnTdSY4LeDgnKZBktT6Exsgj"
);

const sha=b=>crypto.createHash("sha256")
  .update(b).digest("hex");

let signingAttempts=0;

const wallet={
  publicKey:PAYER,

  async signTransaction(){
    signingAttempts++;
    throw new Error("SIGNING_DISABLED");
  },

  async signAllTransactions(){
    signingAttempts++;
    throw new Error("SIGNING_DISABLED");
  }
};

async function main(){

  console.log("=== FULL BUILDER PROBE ===");

  const key=process.env.PYTH_API_KEY?.trim();

  if(!key){
    console.log("CREDENTIAL=NOT_AVAILABLE");
    console.log("FULL_BUILDER_PROBE=REVIEW_REQUIRED");
    return;
  }

  const c=new w.Connection(
    "https://api.devnet.solana.com",
    "finalized"
  );

  // Explicitly prohibit broadcast.
  c.sendTransaction=async()=>{
    throw new Error("BROADCAST_DISABLED");
  };

  c.sendRawTransaction=async()=>{
    throw new Error("BROADCAST_DISABLED");
  };

  assert.equal(await c.getGenesisHash(),GENESIS);

  const receiver=new pyth.PythSolanaReceiver({
    connection:c,
    wallet
  });

  assert.equal(
    receiver.receiver.programId.toBase58(),
    "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ"
  );

  const config=await c.getAccountInfo(
    pyth.getConfigPda(receiver.receiver.programId),
    "finalized"
  );

  assert(config);
  assert(config.owner.equals(
    receiver.receiver.programId
  ));

  const decoded=receiver.receiver.coder.accounts
    .decode("Config",config.data);

  assert(decoded.wormhole.equals(
    receiver.wormhole.programId
  ));

  console.log("NETWORK=DEVNET");
  console.log("RECEIVER_CONFIG=PASS");

  const close=BigInt(
    Math.floor(Date.now()/1000)-600
  );

  let passed=0;

  const guardianCrypto=loadCrypto(process.cwd());

  let authenticSignatureCount=0;
  let verifiedSignatureCount=0;
  let signatureMarketsPassed=0;
  let negativeTestsPassed=0;

  let merkleMarketsPassed=0;
  let merkleNegativeTestsPassed=0;

  let firstTransactionSimulationsPassed=0;
  let persistentAccountChecksPassed=0;

  let combinedSizePassed=0;
  let combinedSimulationsPassed=0;
  let fullPriceAccountsValidated=0;
  let combinedNonPersistencePassed=0;









  for(const [market,feed] of Object.entries(FEEDS)){

    let stage="HERMES";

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
        cache:"no-store",
        redirect:"error",
        signal:AbortSignal.timeout(10000)
      });

      console.log(market+"_HTTP="+response.status);

      assert.equal(response.status,200);

      const data=await response.json();

      stage="BINARY_VALIDATION";

      assert.equal(data.binary.encoding,"hex");
      assert.equal(data.binary.data.length,1);

      const hex=data.binary.data[0];

      const candidate=validateBinary(
        hex,
        market,
        close,
        BigInt(Math.floor(Date.now()/1000)),
        sdk
      );

      const bytes=Buffer.from(hex,"hex");

      const accumulator=
        sdk.parseAccumulatorUpdateData(bytes);

      const vaa=accumulator.vaa;

      assert(vaa.length>=6);

      const signatureCount=vaa[5];

      assert(vaa.length>=6+66*signatureCount);

      console.log(
        market+"_VAA_BYTES="+vaa.length
      );

      console.log(
        market+"_VAA_SIGNATURE_COUNT="+signatureCount
      );

      console.log(
        market+"_CLOSING_DELAY="+candidate.closingDelay
      );

      console.log(
        market+"_PAYLOAD_SHA256="+sha(bytes)
      );


      stage="GUARDIAN_SET_DISCOVERY";

      assert.equal(vaa[0],1,"UNEXPECTED_VAA_VERSION");

      const guardianIndex=vaa.readUInt32BE(1);

      const guardianSeed=Buffer.alloc(4);

      guardianSeed.writeUInt32BE(
        guardianIndex,0
      );

      const [guardianAddress]=
        w.PublicKey.findProgramAddressSync(
          [
            Buffer.from("GuardianSet"),
            guardianSeed
          ],
          receiver.wormhole.programId
        );

      console.log(
        market+"_GUARDIAN_INDEX="+guardianIndex
      );

      console.log(
        market+"_GUARDIAN_ADDRESS="+
        guardianAddress.toBase58()
      );

      const guardianSnapshot=
        await c.getAccountInfoAndContext(
          guardianAddress,
          "finalized"
        );

      const guardian=guardianSnapshot.value;

      assert(guardian,"GUARDIAN_ACCOUNT_MISSING");

      assert(
        guardian.owner.equals(
          receiver.wormhole.programId
        ),
        "GUARDIAN_OWNER_MISMATCH"
      );

      assert.equal(guardian.executable,false);

      assert(guardian.data.length<=4096,
        "GUARDIAN_ACCOUNT_TOO_LARGE");

      console.log(
        market+"_GUARDIAN_OWNER=PASS"
      );

      console.log(
        market+"_GUARDIAN_BYTES="+
        guardian.data.length
      );

      console.log(
        market+"_GUARDIAN_CONTEXT_SLOT="+
        guardianSnapshot.context.slot
      );

      console.log(
        market+"_GUARDIAN_SHA256="+
        sha(guardian.data)
      );

      // GuardianSet is public on-chain account data.
      // Never emit the Hermes credential or VAA bytes.

      console.log(
        market+"_GUARDIAN_ACCOUNT_HEX="+
        guardian.data.toString("hex")
      );

      const signatureIndices=[];

      for(let i=0;i<signatureCount;i++){

        signatureIndices.push(
          vaa[6+i*66]
        );
      }

      assert.equal(
        new Set(signatureIndices).size,
        signatureCount,
        "DUPLICATE_SIGNATURE_INDEX"
      );

      assert(signatureIndices.every(
        (v,i)=>i===0 ||
          v>signatureIndices[i-1]
      ),"INVALID_SIGNATURE_ORDER");

      console.log(
        market+"_SIGNATURE_INDICES="+
        JSON.stringify(signatureIndices)
      );

      const bodyOffset=6+66*signatureCount;

      assert(vaa.length>=bodyOffset+51,
        "INVALID_VAA_BODY");

      const emitterChain=vaa.readUInt16BE(
        bodyOffset+8
      );

      const emitterAddress=new w.PublicKey(
        vaa.subarray(
          bodyOffset+10,
          bodyOffset+42
        )
      );

      const authorized=
        decoded.validDataSources.some(
          source=>
            Number(source.chain)===emitterChain &&
            source.emitter.equals(emitterAddress)
        );

      console.log(
        market+"_EMITTER_CHAIN="+emitterChain
      );

      console.log(
        market+"_EMITTER_ADDRESS="+
        emitterAddress.toBase58()
      );

      assert(authorized,
        "UNAUTHORIZED_VAA_EMITTER");

      console.log(
        market+"_AUTHORIZED_EMITTER=PASS"
      );

      const accountNames=(
        receiver.wormhole.idl.accounts||[]
      ).map(a=>a.name);

      console.log(
        market+"_WORMHOLE_IDL_ACCOUNTS="+
        JSON.stringify(accountNames)
      );

      console.log(
        market+"_GUARDIAN_DISCOVERY=PASS"
      );


      stage="AUTHENTIC_SIGNATURE_VERIFICATION";

      const guardianDecoded=decodeGuardianSet(
        guardian.data,
        guardianIndex
      );

      assert.equal(guardianDecoded.index,1,
        "GUARDIAN_SET_CHANGED");

      assert.equal(guardianDecoded.count,5,
        "GUARDIAN_COUNT_CHANGED");

      assert.equal(signatureCount,3,
        "SIGNATURE_COUNT_CHANGED");

      const chainNow=await c.getBlockTime(
        guardianSnapshot.context.slot
      );

      assert(Number.isSafeInteger(chainNow),
        "CHAIN_CLOCK_UNAVAILABLE");

      assert(chainNow>0,
        "INVALID_CHAIN_CLOCK");

      assert(
        guardianDecoded.creationTime<=chainNow,
        "GUARDIAN_CREATED_IN_FUTURE"
      );

      authenticSignatureCount+=signatureCount;

      const verification=verifyVaaSignatures(
        vaa,
        guardian.data,
        chainNow,
        guardianCrypto
      );

      assert.equal(
        verification.verifiedSignatures,
        signatureCount,
        "SIGNATURE_VERIFICATION_INCOMPLETE"
      );

      assert.equal(
        verification.allIncludedSignaturesValid,
        true
      );

      assert.equal(
        verification.fullVerification,
        false
      );

      assert.equal(
        verification.settlementAuthorized,
        false
      );

      verifiedSignatureCount+=
        verification.verifiedSignatures;

      signatureMarketsPassed++;

      console.log(
        market+"_CRYPTO_RESULT="+
        JSON.stringify(verification)
      );

      console.log(
        market+"_ECDSA_SIGNATURES="+
        verification.verifiedSignatures+
        "/"+signatureCount
      );

      console.log(
        market+"_GUARDIAN_COUNT="+
        guardianDecoded.count
      );

      console.log(
        market+"_CHAIN_CLOCK="+chainNow
      );

      console.log(
        market+"_SIGNATURES_CRYPTOGRAPHICALLY_VALID=PASS"
      );

      stage="AUTHENTIC_NEGATIVE_TESTS";

      // All mutations are isolated copies.
      // No modified payload is sent to Solana.

      const modifiedBody=Buffer.from(vaa);

      modifiedBody[modifiedBody.length-1]^=1;

      assert.throws(()=>verifyVaaSignatures(
        modifiedBody,
        guardian.data,
        chainNow,
        guardianCrypto
      ));

      negativeTestsPassed++;

      console.log(
        market+"_MODIFIED_BODY_REJECTED=PASS"
      );

      const modifiedSignature=Buffer.from(vaa);

      modifiedSignature[10]^=1;

      assert.throws(()=>verifyVaaSignatures(
        modifiedSignature,
        guardian.data,
        chainNow,
        guardianCrypto
      ));

      negativeTestsPassed++;

      console.log(
        market+"_MODIFIED_SIGNATURE_REJECTED=PASS"
      );

      const duplicateSigner=Buffer.from(vaa);

      duplicateSigner[6+66]=duplicateSigner[6];

      assert.throws(()=>verifyVaaSignatures(
        duplicateSigner,
        guardian.data,
        chainNow,
        guardianCrypto
      ));

      negativeTestsPassed++;

      console.log(
        market+"_DUPLICATE_SIGNER_REJECTED=PASS"
      );

      const wrongGuardian=Buffer.from(
        guardian.data
      );

      wrongGuardian[
        16+20*signatureIndices[0]
      ]^=1;

      assert.throws(()=>verifyVaaSignatures(
        vaa,
        wrongGuardian,
        chainNow,
        guardianCrypto
      ));

      negativeTestsPassed++;

      console.log(
        market+"_WRONG_GUARDIAN_REJECTED=PASS"
      );


      stage="AUTHENTIC_MERKLE_VERIFICATION";

      assert.equal(
        verification.allIncludedSignaturesValid,
        true
      );

      const matchingUpdates=
        accumulator.updates.filter(update=>{

          const message=
            sdk.parsePriceFeedMessage(
              update.message
            );

          return message.feedId
            .toString("hex")===feed;
        });

      assert.equal(
        matchingUpdates.length,1,
        "AMBIGUOUS_MERKLE_UPDATE"
      );

      const selected=matchingUpdates[0];

      assert(Buffer.isBuffer(selected.message));

      const proof=normalizeProof(
        selected.proof
      );

      assert(proof.length>0,
        "EMPTY_AUTHENTIC_MERKLE_PROOF");

      const merkle=verifyMerkleInclusion(
        guardianCrypto,
        vaa,
        selected.message,
        proof
      );

      assert.equal(
        merkle.merkleInclusionVerified,true
      );

      assert.equal(
        merkle.signedRoot,
        merkle.calculatedRoot
      );

      assert.equal(
        merkle.fullVerification,false
      );

      assert.equal(
        merkle.settlementAuthorized,false
      );

      merkleMarketsPassed++;

      console.log(
        market+"_MERKLE_RESULT="+
        JSON.stringify(merkle)
      );

      console.log(
        market+"_MERKLE_DEPTH="+
        proof.length
      );

      console.log(
        market+"_MERKLE_INCLUSION=PASS"
      );

      console.log(
        market+"_SIGNED_PRICE_BINDING=PASS"
      );

      stage="AUTHENTIC_MERKLE_NEGATIVE_TESTS";

      // All negative cases use isolated copies.

      const modifiedMessage=
        Buffer.from(selected.message);

      modifiedMessage[
        modifiedMessage.length-1
      ]^=1;

      assert.throws(()=>verifyMerkleInclusion(
        guardianCrypto,
        vaa,
        modifiedMessage,
        proof
      ));

      merkleNegativeTestsPassed++;

      console.log(
        market+"_MERKLE_MODIFIED_MESSAGE_REJECTED=PASS"
      );

      const modifiedProof=proof.map(
        node=>Buffer.from(node)
      );

      modifiedProof[0][0]^=1;

      assert.throws(()=>verifyMerkleInclusion(
        guardianCrypto,
        vaa,
        selected.message,
        modifiedProof
      ));

      merkleNegativeTestsPassed++;

      console.log(
        market+"_MERKLE_MODIFIED_PROOF_REJECTED=PASS"
      );

      const modifiedRoot=Buffer.from(vaa);

      modifiedRoot[
        modifiedRoot.length-1
      ]^=1;

      assert.throws(()=>verifyMerkleInclusion(
        guardianCrypto,
        modifiedRoot,
        selected.message,
        proof
      ));

      merkleNegativeTestsPassed++;

      console.log(
        market+"_MERKLE_MODIFIED_ROOT_REJECTED=PASS"
      );

      assert.throws(()=>verifyMerkleInclusion(
        guardianCrypto,
        vaa,
        selected.message,
        proof.slice(0,-1)
      ));

      merkleNegativeTestsPassed++;

      console.log(
        market+"_MERKLE_TRUNCATED_PROOF_REJECTED=PASS"
      );

      const wrongFeedMessage=
        Buffer.from(selected.message);

      // PriceFeedMessage:
      // byte 0 = message type
      // bytes 1..32 = feed ID.

      assert(wrongFeedMessage.length>=33);

      assert.equal(
        wrongFeedMessage[0],0,
        "UNEXPECTED_PRICE_MESSAGE_TYPE"
      );

      const otherFeed=market==="SOLUSD"
        ?FEEDS.DOGEUSD
        :FEEDS.SOLUSD;

      Buffer.from(otherFeed,"hex")
        .copy(wrongFeedMessage,1);

      assert.throws(()=>verifyMerkleInclusion(
        guardianCrypto,
        vaa,
        wrongFeedMessage,
        proof
      ));

      merkleNegativeTestsPassed++;

      console.log(
        market+"_MERKLE_WRONG_FEED_REJECTED=PASS"
      );

      stage="FULL_INSTRUCTIONS";

      const builder=receiver.newTransactionBuilder({
        closeUpdateAccounts:false
      });

      await builder.addPostPriceUpdates([
        bytes.toString("base64")
      ]);

      const updateAccount=builder.getPriceUpdateAccount(
        "0x"+feed
      );

      assert(updateAccount instanceof w.PublicKey);

      stage="TRANSACTION_CONSTRUCTION";

      const transactions=
        await builder.buildVersionedTransactions({
          computeUnitPriceMicroLamports:0,
          tightComputeBudget:true
        });

      assert(transactions.length>0);
      assert(transactions.length<=16);

      const allowedPrograms=new Set([
        receiver.receiver.programId.toBase58(),
        receiver.wormhole.programId.toBase58(),
        w.SystemProgram.programId.toBase58(),
        w.ComputeBudgetProgram.programId.toBase58()
      ]);

      let instructions=0;
      let receiverInstructions=0;
      let wormholeInstructions=0;
      let maximumSize=0;

      for(const entry of transactions){

        const tx=entry.tx;

        assert(tx instanceof w.VersionedTransaction);

        assert(tx.message.staticAccountKeys[0]
          .equals(PAYER));

        assert.equal(
          tx.message.addressTableLookups.length,0
        );

        assert(tx.signatures.every(
          s=>s.every(byte=>byte===0)
        ),"UNEXPECTED_SIGNATURE");

        const size=tx.serialize().length;

        assert(size<=1232);

        maximumSize=Math.max(maximumSize,size);

        for(const ix of tx.message.compiledInstructions){

          const program=tx.message.staticAccountKeys[
            ix.programIdIndex
          ].toBase58();

          assert(
            allowedPrograms.has(program),
            "UNEXPECTED_PROGRAM"
          );

          instructions++;

          if(program===receiver.receiver.programId.toBase58()){
            receiverInstructions++;
          }

          if(program===receiver.wormhole.programId.toBase58()){
            wormholeInstructions++;
          }
        }
      }

      assert(receiverInstructions>0);
      assert(wormholeInstructions>0);

      console.log(
        market+"_TRANSACTIONS="+transactions.length
      );

      console.log(
        market+"_INSTRUCTIONS="+instructions
      );

      console.log(
        market+"_MAX_TRANSACTION_BYTES="+maximumSize
      );

      console.log(
        market+"_RECEIVER_INSTRUCTIONS="+receiverInstructions
      );

      console.log(
        market+"_WORMHOLE_INSTRUCTIONS="+wormholeInstructions
      );


      stage="DEVNET_FIRST_TRANSACTION_SIMULATION";

      assert.equal(
        verification.allIncludedSignaturesValid,
        true
      );

      assert.equal(
        merkle.merkleInclusionVerified,
        true
      );

      assert.equal(
        await c.getGenesisHash(),
        GENESIS
      );

      const first=transactions[0];

      const firstTx=first.tx;

      assert(firstTx instanceof
        w.VersionedTransaction);

      assert(firstTx.signatures.every(
        signature=>signature.every(
          byte=>byte===0
        )
      ),"UNEXPECTED_SIGNATURE");

      const trackedAddresses=firstTx.message
        .staticAccountKeys.filter(
          (address,index)=>
            index!==0 &&
            firstTx.message.isAccountWritable(index)
        );

      assert(trackedAddresses.length>0);

      assert(trackedAddresses.length<=16);

      const before=
        await c.getMultipleAccountsInfoAndContext(
          trackedAddresses,
          {commitment:"finalized"}
        );

      const newAddresses=trackedAddresses.filter(
        (address,index)=>before.value[index]===null
      );

      assert(newAddresses.length>0,
        "NO_NEW_ACCOUNT_CANDIDATES");

      console.log(
        market+"_SIMULATION_NEW_ACCOUNTS="+
        newAddresses.length
      );

      const rawTx=firstTx.serialize();

      assert(rawTx.length<=1232);

      const simulation=
        await c.simulateTransaction(firstTx,{
          sigVerify:false,
          replaceRecentBlockhash:true,
          commitment:"finalized",
          minContextSlot:before.context.slot,
          accounts:{
            encoding:"base64",
            addresses:newAddresses.map(
              address=>address.toBase58()
            )
          }
        });

      const result=simulation.value;

      console.log(
        market+"_SIMULATION_CONTEXT_SLOT="+
        simulation.context.slot
      );

      console.log(
        market+"_SIMULATION_ERROR="+
        JSON.stringify(result.err)
      );

      console.log(
        market+"_SIMULATION_COMPUTE_UNITS="+
        String(result.unitsConsumed??"UNAVAILABLE")
      );

      const logs=Array.isArray(result.logs)
        ?result.logs
        :[];

      // Log only known diagnostic categories.
      // Do not log account data or raw transactions.

      const filteredLogs=logs.filter(line=>
        /^(Program [1-9A-HJ-NP-Za-km-z]+ (invoke|success|failed|consumed)|Program log: Instruction:|Program log: AnchorError)/.test(line)
      );

      for(const line of filteredLogs.slice(0,60)){

        console.log(
          market+"_SIMULATION_LOG="+
          line.slice(0,500)
        );
      }

      const after=
        await c.getMultipleAccountsInfoAndContext(
          newAddresses,{
            commitment:"finalized",
            minContextSlot:simulation.context.slot
          }
        );

      assert(
        after.value.every(account=>account===null),
        "UNEXPECTED_PERSISTENT_ACCOUNT"
      );

      persistentAccountChecksPassed++;

      console.log(
        market+"_NO_PERSISTENT_ACCOUNTS=PASS"
      );

      assert.equal(
        result.err,null,
        "FIRST_TRANSACTION_SIMULATION_REJECTED"
      );

      const wormholeId=
        receiver.wormhole.programId.toBase58();

      assert(
        logs.includes(
          "Program "+wormholeId+" success"
        ),
        "WORMHOLE_SUCCESS_NOT_OBSERVED"
      );

      const verifyInstructionObserved=
        logs.some(line=>
          /Instruction: VerifyEncodedVaaV1/i.test(line)
        );

      console.log(
        market+"_VERIFY_ENCODED_VAA_OBSERVED="+
        (verifyInstructionObserved?"YES":"NO")
      );

      assert(Array.isArray(result.accounts));

      assert.equal(
        result.accounts.length,
        newAddresses.length
      );

      let simulatedWormholeAccounts=0;

      for(const account of result.accounts){

        if(!account) continue;

        if(account.owner===wormholeId){
          simulatedWormholeAccounts++;
        }
      }

      assert(simulatedWormholeAccounts>0,
        "SIMULATED_WORMHOLE_ACCOUNT_MISSING");

      console.log(
        market+"_SIMULATED_WORMHOLE_ACCOUNTS="+
        simulatedWormholeAccounts
      );

      firstTransactionSimulationsPassed++;

      console.log(
        market+"_FIRST_TRANSACTION_SIMULATION=PASS"
      );


      stage="COMBINED_TRANSACTION_CONSTRUCTION";

      assert.equal(transactions.length,2,
        "UNEXPECTED_TRANSACTION_COUNT");

      assert.equal(
        await c.getGenesisHash(),
        GENESIS
      );

      const allInstructions=[];

      for(const entry of transactions){

        const message=entry.tx.message;

        assert.equal(
          message.addressTableLookups.length,0
        );

        const decompiled=
          w.TransactionMessage.decompile(message);

        assert(decompiled.payerKey.equals(PAYER));

        for(const ix of decompiled.instructions){

          if(ix.programId.equals(
            w.ComputeBudgetProgram.programId
          )){
            continue;
          }

          allInstructions.push(ix);
        }
      }

      const combinedWormholeId=
        receiver.wormhole.programId;

      const receiverId=
        receiver.receiver.programId;

      const discriminator=name=>
        crypto.createHash("sha256")
          .update("global:"+name)
          .digest()
          .subarray(0,8);

      const isInstruction=(ix,program,name)=>
        ix.programId.equals(program) &&
        ix.data.length>=8 &&
        ix.data.subarray(0,8)
          .equals(discriminator(name));

      const verifyIndex=
        allInstructions.findIndex(ix=>
          isInstruction(
            ix,
            combinedWormholeId,
            "verify_encoded_vaa_v1"
          )
        );

      const postIndex=
        allInstructions.findIndex(ix=>
          isInstruction(
            ix,
            receiverId,
            "post_update"
          )
        );

      assert(verifyIndex>=0,
        "FULL_WORMHOLE_VERIFY_MISSING");

      assert(postIndex>verifyIndex,
        "INVALID_POST_UPDATE_ORDER");

      assert(!allInstructions.some(ix=>
        isInstruction(
          ix,
          receiverId,
          "post_update_atomic"
        )
      ),"PARTIAL_VERIFICATION_NOT_ALLOWED");

      const blockhash=await c.getLatestBlockhash(
        "finalized"
      );

      const message=new w.TransactionMessage({
        payerKey:PAYER,
        recentBlockhash:blockhash.blockhash,
        instructions:[
          w.ComputeBudgetProgram
            .setComputeUnitLimit({
              units:600000
            }),
          ...allInstructions
        ]
      }).compileToV0Message();

      const combinedTx=
        new w.VersionedTransaction(message);

      assert(combinedTx.signatures.every(
        signature=>signature.every(
          byte=>byte===0
        )
      ));

      let combinedSize=null;

      try{

        combinedSize=
          combinedTx.serialize().length;

      }catch{

        console.log(
          market+"_COMBINED_SIZE=OVERFLOW"
        );
      }

      console.log(
        market+"_COMBINED_TRANSACTION_BYTES="+
        String(combinedSize??"UNAVAILABLE")
      );

      if(combinedSize===null ||
         combinedSize>1232){

        console.log(
          market+"_COMBINED_SIZE_LIMIT=FAIL"
        );

        console.log(
          market+"_COMBINED_SIMULATION=NOT_EXECUTED"
        );

      }else{

        combinedSizePassed++;

        console.log(
          market+"_COMBINED_SIZE_LIMIT=PASS"
        );

        stage="COMBINED_TRANSACTION_SIMULATION";

        const writable=message
          .staticAccountKeys.filter(
            (address,index)=>
              index!==0 &&
              message.isAccountWritable(index)
          );

        assert(writable.length>0);
        assert(writable.length<=16);

        const snapshot=
          await c.getMultipleAccountsInfoAndContext(
            writable,
            {commitment:"finalized"}
          );

        const newAccounts=writable.filter(
          (address,index)=>
            snapshot.value[index]===null
        );

        assert(newAccounts.some(
          address=>address.equals(updateAccount)
        ),"PRICE_ACCOUNT_NOT_NEW");

        const combinedSimulation=
          await c.simulateTransaction(
            combinedTx,{
              sigVerify:false,
              replaceRecentBlockhash:true,
              commitment:"finalized",
              minContextSlot:snapshot.context.slot,
              accounts:{
                encoding:"base64",
                addresses:newAccounts.map(
                  address=>address.toBase58()
                )
              }
            }
          );

        const value=combinedSimulation.value;

        console.log(
          market+"_COMBINED_ERROR="+
          JSON.stringify(value.err)
        );

        console.log(
          market+"_COMBINED_COMPUTE_UNITS="+
          String(value.unitsConsumed??"UNAVAILABLE")
        );

        const combinedLogs=value.logs||[];

        for(const line of combinedLogs.filter(
          line=>
            /^(Program [1-9A-HJ-NP-Za-km-z]+ (invoke|success|failed|consumed)|Program log: Instruction:|Program log: AnchorError)/.test(line)
        ).slice(0,80)){

          console.log(
            market+"_COMBINED_LOG="+
            line.slice(0,500)
          );
        }

        const afterCombined=
          await c.getMultipleAccountsInfoAndContext(
            newAccounts,{
              commitment:"finalized",
              minContextSlot:
                combinedSimulation.context.slot
            }
          );

        assert(afterCombined.value.every(
          account=>account===null
        ),"UNEXPECTED_PERSISTENT_ACCOUNT");

        combinedNonPersistencePassed++;

        console.log(
          market+"_COMBINED_NON_PERSISTENCE=PASS"
        );

        assert.equal(value.err,null,
          "COMBINED_SIMULATION_REJECTED");

        assert(combinedLogs.some(line=>
          /Instruction: VerifyEncodedVaaV1/i.test(line)
        ));

        assert(combinedLogs.some(line=>
          /Instruction: PostUpdate$/i.test(line)
        ));

        assert(combinedLogs.includes(
          "Program "+combinedWormholeId.toBase58()+" success"
        ));

        assert(combinedLogs.includes(
          "Program "+receiverId.toBase58()+" success"
        ));

        combinedSimulationsPassed++;

        console.log(
          market+"_COMBINED_SIMULATION=PASS"
        );

        stage="SIMULATED_FULL_PRICE_ACCOUNT";

        const priceIndex=newAccounts.findIndex(
          address=>address.equals(updateAccount)
        );

        assert(priceIndex>=0);

        assert(Array.isArray(value.accounts));

        const simulatedPrice=
          value.accounts[priceIndex];

        assert(simulatedPrice);

        assert.equal(
          simulatedPrice.owner,
          receiverId.toBase58()
        );

        assert.equal(
          simulatedPrice.executable,false
        );

        const accountData=Buffer.isBuffer(
          simulatedPrice.data
        )
          ?simulatedPrice.data
          :Buffer.from(
            simulatedPrice.data[0],
            "base64"
          );

        assert.equal(accountData.length,134,
          "INVALID_PRICE_ACCOUNT_LENGTH");

        const expectedDiscriminator=
          crypto.createHash("sha256")
            .update("account:PriceUpdateV2")
            .digest()
            .subarray(0,8);

        assert(accountData.subarray(0,8)
          .equals(expectedDiscriminator));

        assert.equal(accountData[40],1,
          "PRICE_ACCOUNT_NOT_FULL");

        const decodedPrice={
          feedId:accountData
            .subarray(41,73)
            .toString("hex"),

          rawPrice:accountData
            .readBigInt64LE(73),

          confidence:accountData
            .readBigUInt64LE(81),

          exponent:accountData
            .readInt32LE(89),

          publishTime:accountData
            .readBigInt64LE(93),

          previousPublishTime:accountData
            .readBigInt64LE(101)
        };

        assert.equal(decodedPrice.feedId,feed);

        assert.equal(
          decodedPrice.rawPrice.toString(),
          candidate.rawPrice
        );

        assert.equal(
          decodedPrice.confidence.toString(),
          candidate.confidence
        );

        assert.equal(
          decodedPrice.exponent,
          candidate.exponent
        );

        assert.equal(
          decodedPrice.publishTime.toString(),
          candidate.publishTime
        );

        assert.equal(
          decodedPrice.previousPublishTime.toString(),
          candidate.previousPublishTime
        );

        assert(
          decodedPrice.previousPublishTime<close
        );

        assert(decodedPrice.publishTime>=close);

        assert(
          decodedPrice.publishTime-close<=60n
        );

        fullPriceAccountsValidated++;

        console.log(
          market+"_PRICE_ACCOUNT_OWNER=PASS"
        );

        console.log(
          market+"_VERIFICATION_LEVEL=FULL"
        );

        console.log(
          market+"_SIMULATED_PRICE_BINDING=PASS"
        );

        console.log(
          market+"_FULL_PRICE_ACCOUNT=PASS"
        );
      }

      console.log(market+"_FULL_BUILD=PASS");

      passed++;

    }catch(error){

      console.log(market+"_FAILED_STAGE="+stage);
      console.log(market+"_ERROR_TYPE="+error.name);
      console.log(market+"_FULL_BUILD=REVIEW_REQUIRED");

    }
  }

  assert.equal(await c.getGenesisHash(),GENESIS);

  assert.equal(signingAttempts,0);

  console.log("=== FULL BUILDER PROBE SUMMARY ===");

  console.log(
    "AUTHENTIC_SIGNATURES_RECEIVED="+
    authenticSignatureCount+"/6"
  );

  console.log(
    "AUTHENTIC_SIGNATURES_VERIFIED="+
    verifiedSignatureCount+"/6"
  );

  console.log(
    "SIGNATURE_MARKETS_PASSED="+
    signatureMarketsPassed+"/2"
  );

  console.log(
    "AUTHENTIC_NEGATIVE_TESTS="+
    negativeTestsPassed+"/8"
  );

  console.log(
    "INDEPENDENT_SIGNATURE_VERIFICATION="+(
      authenticSignatureCount===6 &&
      verifiedSignatureCount===6 &&
      signatureMarketsPassed===2 &&
      negativeTestsPassed===8
      ?"PASS":"REVIEW_REQUIRED"
    )
  );



  console.log(
    "AUTHENTIC_MERKLE_PROOFS="+
    merkleMarketsPassed+"/2"
  );

  console.log(
    "AUTHENTIC_MERKLE_NEGATIVE_TESTS="+
    merkleNegativeTestsPassed+"/10"
  );

  console.log(
    "MERKLE_PROOF_VERIFIED="+(
      merkleMarketsPassed===2
      ?"PASS":"NO"
    )
  );

  const independentCryptoReady=
    authenticSignatureCount===6 &&
    verifiedSignatureCount===6 &&
    signatureMarketsPassed===2 &&
    negativeTestsPassed===8 &&
    merkleMarketsPassed===2 &&
    merkleNegativeTestsPassed===10;

  console.log(
    "INDEPENDENT_CRYPTO_VALIDATION="+(
      independentCryptoReady
      ?"PASS":"REVIEW_REQUIRED"
    )
  );



  console.log("EFFECTIVE_ONCHAIN_QUORUM_VERIFIED=NO");



  console.log(
    "FIRST_TRANSACTION_SIMULATIONS="+
    firstTransactionSimulationsPassed+"/2"
  );

  console.log(
    "NO_PERSISTENT_ACCOUNT_CHECKS="+
    persistentAccountChecksPassed+"/2"
  );

  console.log(
    "FIRST_TRANSACTION_RPC_SIMULATION="+(
      firstTransactionSimulationsPassed===2 &&
      persistentAccountChecksPassed===2
      ?"PASS":"REVIEW_REQUIRED"
    )
  );



  console.log(
    "COMBINED_SIZE_CHECKS="+
    combinedSizePassed+"/2"
  );

  console.log(
    "COMBINED_RPC_SIMULATIONS="+
    combinedSimulationsPassed+"/2"
  );

  console.log(
    "SIMULATED_FULL_PRICE_ACCOUNTS="+
    fullPriceAccountsValidated+"/2"
  );

  console.log(
    "COMBINED_NON_PERSISTENCE="+
    combinedNonPersistencePassed+"/2"
  );

  const fullSimulationReady=
    combinedSizePassed===2 &&
    combinedSimulationsPassed===2 &&
    fullPriceAccountsValidated===2 &&
    combinedNonPersistencePassed===2;

  console.log(
    "FULL_SEQUENCE_RPC_SIMULATION="+(
      fullSimulationReady
      ?"PASS":"REVIEW_REQUIRED"
    )
  );

  console.log(
    "FULL_PRICE_UPDATE_SIMULATED="+(
      fullSimulationReady?"YES":"NO"
    )
  );

  console.log("PERSISTENT_FULL_PRICE_UPDATE=NO");

  console.log("SECOND_TRANSACTION_STANDALONE_SIMULATED=NO");



  console.log("FULL_VERIFICATION_EXECUTED=NO");


  console.log("FULL_BUILD_CANDIDATES="+passed+"/2");
  console.log("SIGNING_ATTEMPTS="+signingAttempts);
  console.log("TRANSACTIONS_SENT=0");
  console.log("CRYPTOGRAPHIC_VERIFICATION=NO");
  console.log("API_KEY_EXPOSED=NO");
  console.log("SETTLEMENT_AUTHORIZED=NO");
  console.log("MAINNET_READY=NO");

  console.log(
    "FULL_BUILDER_PROBE="+(
      passed===2?"PASS":"REVIEW_REQUIRED"
    )
  );
}

main().catch(error=>{
  console.log("ERROR_TYPE="+error.name);
  console.log("FULL_BUILDER_PROBE=REVIEW_REQUIRED");
  process.exitCode=1;
});
