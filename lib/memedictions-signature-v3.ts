import {
  PublicKey,
  Transaction,
} from "@solana/web3.js";

const PACKET_LIMIT = 1232;

function validateSize(bytes: Buffer): void {

  if (
    !Buffer.isBuffer(bytes) ||
    bytes.length === 0 ||
    bytes.length > PACKET_LIMIT
  ) {
    throw new Error("INVALID_TRANSACTION_SIZE");
  }
}

export function verifyWalletSignedTransaction(
  approvedUnsigned: Buffer,
  walletSigned: Buffer,
  expectedWallet: PublicKey
) {

  validateSize(approvedUnsigned);
  validateSize(walletSigned);

  if (!PublicKey.isOnCurve(
    expectedWallet.toBytes()
  )) {
    throw new Error("INVALID_WALLET_SIGNER");
  }

  const approved =
    Transaction.from(approvedUnsigned);

  const signed =
    Transaction.from(walletSigned);

  if (
    approved.signatures.length !== 1 ||
    signed.signatures.length !== 1
  ) {
    throw new Error("INVALID_SIGNER_COUNT");
  }

  if (approved.signatures.some(
    entry => entry.signature !== null
  )) {
    throw new Error("APPROVED_TRANSACTION_ALREADY_SIGNED");
  }

  if (
    !approved.feePayer?.equals(expectedWallet) ||
    !signed.feePayer?.equals(expectedWallet)
  ) {
    throw new Error("WALLET_FEE_PAYER_MISMATCH");
  }

  if (
    !approved.signatures[0].publicKey.equals(
      expectedWallet
    ) ||
    !signed.signatures[0].publicKey.equals(
      expectedWallet
    )
  ) {
    throw new Error("WALLET_SIGNER_MISMATCH");
  }

  const approvedMessage =
    approved.serializeMessage();

  const signedMessage =
    signed.serializeMessage();

  if (!approvedMessage.equals(signedMessage)) {
    throw new Error("SIGNED_MESSAGE_MISMATCH");
  }

  const canonicalApproved =
    approved.serialize({
      requireAllSignatures: false,
      verifySignatures: false,
    });

  if (!canonicalApproved.equals(
    approvedUnsigned
  )) {
    throw new Error("NON_CANONICAL_APPROVED_TRANSACTION");
  }

  const signature =
    signed.signatures[0].signature;

  if (
    !signature ||
    signature.length !== 64
  ) {
    throw new Error("MISSING_WALLET_SIGNATURE");
  }

  if (!signed.verifySignatures(true)) {
    throw new Error("INVALID_CRYPTOGRAPHIC_SIGNATURE");
  }

  const canonicalSigned =
    signed.serialize({
      requireAllSignatures: true,
      verifySignatures: true,
    });

  if (!canonicalSigned.equals(walletSigned)) {
    throw new Error("NON_CANONICAL_SIGNED_TRANSACTION");
  }

  return {
    wallet: expectedWallet.toBase58(),
    signatureVerified: true as const,
    messagePreserved: true as const,
    mode: "SIGNATURE_VALIDATION_ONLY" as const,
    broadcastAllowed: false as const,
  };
}
