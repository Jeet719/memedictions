"use client";

import WalletStandardPanel from "./wallet-standard-panel";

import {
  useConnectedWallet,
} from "@solana/kit-plugin-wallet/react";

import {
  useClient,
} from "@solana/react";

import {
  testSolanaClient,
} from "@/lib/solana/test-client";


import {

  useEffect,

  useState,

} from "react";

import {

  Connection,

  LAMPORTS_PER_SOL,

  PublicKey,
  Transaction,

} from "@solana/web3.js";

import {

  Buffer,

} from "buffer";

import {
  getTransactionCodec,
} from "@solana/transactions";

const DEVNET_RPC =
  "https://api.devnet.solana.com";

const V2_PROGRAM_ID =
  "6ePYpybRkB9EBZetcprsxXuxZbVF2xv9qcBUgd6nahfy";

type Direction =

  | "SUBE"

  | "BAJA";

type Outcome =

  | "SUBE"

  | "BAJA"

  | "VOID";

interface PrepareRoundResponse {

  ok: boolean;

  error?: string;

  code?: string;

  transaction?: string;

  roundAddress?: string;

  roundId?: string;

  blockhash?: string;

  lastValidBlockHeight?: number;

  programId?: string;

  network?: string;

  market?: string;

  chainTime?: number;

  closingTime?: number;

  openingPrice?: number;

  openingPriceTimestamp?: number;

}

interface SendRoundResponse {

  ok: boolean;

  error?: string;

  signature?: string;

  network?: string;

}

interface PreparePredictionResponse {

  ok: boolean;

  error?: string;

  code?: string;

  transaction?: string;

  predictionAddress?: string;

  blockhash?: string;

  lastValidBlockHeight?: number;

  programId?: string;

  network?: string;

}

interface SendPredictionResponse {

  ok: boolean;

  error?: string;

  signature?: string;

  network?: string;

}

interface PrepareCloseResponse {

  ok: boolean;

  error?: string;

  code?: string;

  transaction?: string;

  roundAddress?: string;

  resultAddress?: string;

  blockhash?: string;

  lastValidBlockHeight?: number;

  programId?: string;

  network?: string;

  closingPrice?: number;

  closingPriceTimestamp?: number;

  chainTime?: number;

  closingTime?: number;

}

interface SendCloseResponse {

  ok: boolean;

  error?: string;

  signature?: string;

  network?: string;

}


interface DevnetStateResponse {
  ok: boolean;
  error?: string;

  round?: {
    address: string;
    market: string;
    roundId: string;
    authority: string;
    openingPrice: number;
    openingPriceTimestamp: number;
    closingTime: number;
    isOpen: boolean | null;
  };

  wallet?: string | null;

  prediction?: {
    address: string;
    direction: Direction;
    points: number;
  } | null;

  result?: {
    address: string;
    openingPrice: number;
    closingPrice: number;
    closingPriceTimestamp: number;
    outcome: Direction;
  } | null;

  chainTime?: number | null;
}

function explorerAccountUrl(
  address: string
) {
  return (
    "https://explorer.solana.com/address/" +
    encodeURIComponent(address) +
    "?cluster=devnet"
  );
}

function explorerTransactionUrl(
  signature: string
) {
  return (
    "https://explorer.solana.com/tx/" +
    encodeURIComponent(signature) +
    "?cluster=devnet"
  );
}

function activeRoundStorageKey(
  wallet: string
) {
  return (
    "memedictions.hackathon.test.activeRound." +
    wallet
  );
}

export default function DevnetPage() {

  const walletClient =
    useClient<typeof testSolanaClient>();

  const connectedWallet =
    useConnectedWallet(walletClient);

  const [pageMounted, setPageMounted] =
    useState(false);

  useEffect(() => {
    setPageMounted(true);
  }, []);


  const [programDeployed, setProgramDeployed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const checkProgramDeployment = async () => {
      try {
        const connection = new Connection(
          DEVNET_RPC,
          "confirmed"
        );

        const programId = new PublicKey(
          V2_PROGRAM_ID
        );

        const accountInfo = await connection.getAccountInfo(
          programId,
          "confirmed"
        );

        if (!cancelled) {
          setProgramDeployed(Boolean(accountInfo?.executable));
        }
      } catch (error) {
        console.error(
          "Could not verify Memedictions on Devnet:",
          error
        );

        if (!cancelled) {
          setProgramDeployed(false);
        }
      }
    };

    void checkProgramDeployment();

    return () => {
      cancelled = true;
    };
  }, []);


  /*

   * ===================================

   * WALLET

   * ===================================

   */

  const [

    walletAddress,

    setWalletAddress,

  ] = useState("");

  const [

    balance,

    setBalance,

  ] =

    useState<number | null>(

      null

    );

  const [

    balanceLoading,

    setBalanceLoading,

  ] = useState(false);

  /*

   * ===================================

   * RONDA

   * ===================================

   */

  const [

    market,

    setMarket,

  ] = useState(

    "BONK"

  );

  const [

    durationSeconds,

    setDurationSeconds,

  ] = useState(

    180

  );

  const [

    openingPrice,

    setOpeningPrice,

  ] = useState(

    100

  );

  const [

    closingPrice,

    setClosingPrice,

  ] = useState(

    110

  );

  const [

    roundAddress,

    setRoundAddress,

  ] = useState("");

  const [

    roundId,

    setRoundId,

  ] = useState("");

  const [

    roundClosingTime,

    setRoundClosingTime,

  ] =

    useState<number | null>(

      null

    );

  const [

    roundPreparing,

    setRoundPreparing,

  ] = useState(false);

  const [

    roundSending,

    setRoundSending,

  ] = useState(false);

  const [

    roundSignature,

    setRoundSignature,

  ] = useState("");

  const [

    preparedRound,

    setPreparedRound,

  ] = useState<{
    transaction: string;
    blockhash: string;
    lastValidBlockHeight: number;
    roundAddress: string;
    roundId: string;
    closingTime: number;
  } | null>(null);


  /*

   * ===================================

   * PREDICCIÓN

   * ===================================

   */

  const [

    direction,

    setDirection,

  ] =

    useState<Direction>(

      "SUBE"

    );

  const [

    points,

    setPoints,

  ] = useState(

    100

  );

  const [

    predictionPreparing,

    setPredictionPreparing,

  ] = useState(false);

  const [

    predictionSending,

    setPredictionSending,

  ] = useState(false);

  const [

    predictionAddress,

    setPredictionAddress,

  ] = useState("");

  const [

    predictionSignature,

    setPredictionSignature,

  ] = useState("");

  /*

   * ===================================

   * RESOLUCIÓN

   * ===================================

   */


  const [

    closePreparing,

    setClosePreparing,

  ] = useState(false);

  const [

    closeSending,

    setCloseSending,

  ] = useState(false);

  const [

    resultAddress,

    setResultAddress,

  ] = useState("");

  const [

    resultSignature,

    setResultSignature,

  ] = useState("");

  const [

    resolvedOutcome,

    setResolvedOutcome,

  ] =

    useState<Outcome | null>(

      null

    );

  /*
   * ===================================
   * CICLO AUTOMÁTICO
   * ===================================
   */

  const [
    nextRoundCountdown,
    setNextRoundCountdown,
  ] = useState<number | null>(
    null
  );

  function resetPredictionCycle() {
    if (walletAddress) {
      window.localStorage.removeItem(
        activeRoundStorageKey(
          walletAddress
        )
      );
    }

    setRoundAddress("");
    setRoundId("");
    setRoundClosingTime(null);
    setRoundSignature("");
    setPreparedRound(null);

    setPredictionAddress("");
    setPredictionSignature("");

    setResultAddress("");
    setResultSignature("");
    setResolvedOutcome(null);

    setRoundPreparing(false);
    setRoundSending(false);
    setPredictionPreparing(false);
    setPredictionSending(false);
    setClosePreparing(false);
    setCloseSending(false);

    setErrorMessage("");
    setMessage(
      "New round ready. Your wallet remains connected."
    );

    setNextRoundCountdown(null);
  }

  useEffect(() => {
    if (nextRoundCountdown === null) {
      return;
    }

    if (nextRoundCountdown <= 0) {
      resetPredictionCycle();
      return;
    }

    const timer =
      window.setTimeout(() => {
        setNextRoundCountdown(
          (current) =>
            current === null
              ? null
              : current - 1
        );
      }, 1000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [nextRoundCountdown]);

  /*

   * ===================================

   * RELOJ

   * ===================================

   */

  const [

    now,

    setNow,

  ] = useState(

    Math.floor(

      Date.now() / 1000

    )

  );

  useEffect(() => {

    const timer =

      window.setInterval(

        () => {

          setNow(

            Math.floor(

              Date.now() / 1000

            )

          );

        },

        1000

      );

    return () => {

      window.clearInterval(

        timer

      );

    };

  }, []);

  /*
   * ===================================
   * RECUPERACIÓN ON-CHAIN
   * ===================================
   */

  useEffect(() => {
    if (!walletAddress) {
      return;
    }

    const savedRound =
      window.localStorage.getItem(
        activeRoundStorageKey(
          walletAddress
        )
      );

    if (!savedRound) {
      return;
    }

    void recoverDevnetState(
      savedRound,
      walletAddress
    );
  }, [walletAddress]);

  useEffect(() => {
    if (
      !walletAddress ||
      !roundAddress
    ) {
      return;
    }

    void recoverDevnetState(
      roundAddress,
      walletAddress
    );
  }, [
    walletAddress,
    roundAddress,
  ]);

  /*

   * ===================================

   * MENSAJES

   * ===================================

   */

  const [

    message,

    setMessage,

  ] = useState("");

  const [

    errorMessage,

    setErrorMessage,

  ] = useState("");

  /*

   * ===================================

   * BALANCE

   * ===================================

   */

  async function recoverDevnetState(
    targetRound: string,
    targetWallet?: string
  ) {
    try {
      const params =
        new URLSearchParams({
          round: targetRound,
        });

      if (targetWallet) {
        params.set(
          "wallet",
          targetWallet
        );
      }

      const response =
        await fetch(
          `/api/test/state?${params.toString()}`,
          {
            method: "GET",
            cache: "no-store",
          }
        );

      const data =
        (await response.json()) as DevnetStateResponse;

      if (
        !response.ok ||
        !data.ok ||
        !data.round
      ) {
        throw new Error(
          data.error ||
          "Could not recover the round from Devnet."
        );
      }

      /*
       * La ronda viene de Solana.
       */
      setRoundAddress(
        data.round.address
      );

      setRoundId(
        data.round.roundId
      );

      setMarket(
        data.round.market
      );

      setOpeningPrice(
        data.round.openingPrice
      );

      setRoundClosingTime(
        data.round.closingTime
      );

      /*
       * La predicción pertenece
       * específicamente a la wallet
       * actualmente conectada.
       */
      if (data.prediction) {

        setPredictionAddress(
          data.prediction.address
        );

        setDirection(
          data.prediction.direction
        );

        setPoints(
          data.prediction.points
        );

      } else {

        setPredictionAddress("");
        setPredictionSignature("");

      }

      /*
       * El resultado pertenece a
       * la ronda completa.
       */
      if (data.result) {

        setResultAddress(
          data.result.address
        );

        setClosingPrice(
          data.result.closingPrice
        );

        setResolvedOutcome(
          data.result.outcome
        );

      } else {

        setResultAddress("");
        setResultSignature("");
        setResolvedOutcome(null);

      }

      if (targetWallet) {
        window.localStorage.setItem(
          activeRoundStorageKey(
            targetWallet
          ),
          data.round.address
        );
      }

      return data;

    } catch (error) {

      console.error(
        "V2_DEVNET_STATE_RECOVERY_ERROR",
        error
      );

      return null;
    }
  }

  async function loadBalance(
    addressOverride?: string
  ) {

    const address =
      typeof addressOverride === "string"
        ? addressOverride
        : connectedWallet?.account.address ||
          walletAddress;

    if (!address) {
      setBalance(null);
      return;
    }

    try {
      setBalanceLoading(true);
      setErrorMessage("");

      console.log(
        "V2_DEVNET_BALANCE_API_CHECK",
        {
          wallet: address,
        }
      );

      const response =
        await fetch(
          `/api/test/balance?address=${encodeURIComponent(
            address
          )}`,
          {
            method: "GET",
            cache: "no-store",
          }
        );

      const data =
        await response.json();

      if (
        !response.ok ||
        !data?.ok ||
        typeof data?.sol !== "number"
      ) {
        throw new Error(
          data?.error ||
          "Could not retrieve the Devnet balance."
        );
      }

      console.log(
        "V2_DEVNET_BALANCE_API_RESULT",
        data
      );

      setBalance(data.sol);

    } catch (error) {

      console.error(
        "V2_DEVNET_BALANCE_ERROR",
        error
      );

      setBalance(null);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not retrieve the Devnet balance."
      );

    } finally {

      setBalanceLoading(false);

    }

  }

  /*

   * ===================================

   * CREAR RONDA

   * ===================================

   */

  async function createRound() {

    console.log(
      "MEMEDICTIONS_CREATE_ROUND_CLICKED",
      {
        connectedWallet: Boolean(connectedWallet),
        walletAddress,
        balance,
        market,
        durationSeconds,
        openingPrice,
      }
    );

    if (!connectedWallet) {
      setErrorMessage(
        "Connect a compatible wallet first."
      );
      return;
    }

    if (!connectedWallet.signer) {
      setErrorMessage(
        "The connected wallet cannot sign transactions."
      );
      return;
    }

    const authorityAddress =
      connectedWallet.account.address;

    if (
      walletAddress !== authorityAddress
    ) {
      setWalletAddress(
        authorityAddress
      );

      await loadBalance(
        authorityAddress
      );
    }

    if (

      !/^[A-Z0-9]{2,16}$/.test(

        market

      )

    ) {

      setErrorMessage(

        "The market name must contain between 2 and 16 characters."

      );

      return;

    }

    if (

      !Number.isSafeInteger(

        durationSeconds

      ) ||

      durationSeconds < 15 ||

      durationSeconds > 3600

    ) {

      setErrorMessage(

        "The round duration is invalid."

      );

      return;

    }

    if (
      !Number.isSafeInteger(openingPrice) ||
      openingPrice <= 0
    ) {
      setErrorMessage(
        "The opening price must be a positive integer."
      );

      return;
    }

    if (

      balance === null ||

      balance <= 0

    ) {

      setErrorMessage(

        "The wallet has no Devnet SOL."

      );

      return;

    }

    try {

      setMessage("");

      setErrorMessage("");

      setRoundAddress("");

      setRoundId("");

      setRoundClosingTime(null);

      setRoundSignature("");

      setPredictionAddress("");

      setPredictionSignature("");

      setResultAddress("");

      setResultSignature("");

      setResolvedOutcome(null);

      setRoundPreparing(

        true

      );

      console.log(
        "MEMEDICTIONS_BEFORE_ROUND_PREPARE",
        {
          authorityAddress,
          market,
          durationSeconds,
          openingPrice,
        }
      );

      const prepareResponse =

        await fetch(

          "/api/test/round/prepare",

          {

            method:

              "POST",

            headers: {

              "Content-Type":

                "application/json",

            },

            body:

              JSON.stringify({

                authority:

                  authorityAddress,

                market,

                durationSeconds,

                openingPrice,

              }),

          }

        );

      const prepared =

        await prepareResponse

          .json() as PrepareRoundResponse;

      if (

        !prepareResponse.ok ||

        !prepared.ok

      ) {

        if (

          prepared.code ===

          "V2_DEVNET_PROGRAM_NOT_DEPLOYED"

        ) {

          throw new Error(

            "The Memedictions program is not deployed on Devnet."

          );

        }

        throw new Error(

          prepared.error ||

          "Could not prepare the Devnet round."

        );

      }

      if (

        !prepared.transaction ||

        !prepared.blockhash ||

        prepared

          .lastValidBlockHeight ===

          undefined ||

        !prepared.roundAddress ||

        !prepared.roundId ||

        prepared.closingTime ===

          undefined

      ) {

        throw new Error(

          "The round preparation response is incomplete."

        );

      }

      setRoundPreparing(
        false
      );

      setPreparedRound({
        transaction:
          prepared.transaction,
        blockhash:
          prepared.blockhash,
        lastValidBlockHeight:
          prepared.lastValidBlockHeight,
        roundAddress:
          prepared.roundAddress,
        roundId:
          prepared.roundId,
        closingTime:
          prepared.closingTime,
      });

      console.log(
        "V2_DEVNET_ROUND_PREPARED_OK",
        {
          transactionLength:
            prepared.transaction.length,
          blockhash:
            prepared.blockhash,
          roundAddress:
            prepared.roundAddress,
        }
      );

      setMessage(
        "Round prepared. Sign with your wallet to create it on Devnet."
      );

    } catch (error) {

      console.error(

        "V2_DEVNET_CREATE_ROUND_ERROR",

        error

      );

      setErrorMessage(

        error instanceof Error

          ? error.message

          : "Could not create the Devnet round."

      );

    } finally {

      setRoundPreparing(

        false

      );

      setRoundSending(
        false
      );

    }

  }

  /*

   * ===================================

   * REGISTRAR PREDICCIÓN

   * ===================================

   */

  async function signPreparedRound() {

    if (!connectedWallet) {
      setErrorMessage(
        "Connect a compatible wallet first."
      );
      return;
    }

    if (!preparedRound) {
      setErrorMessage(
        "Prepare the round first."
      );
      return;
    }

    try {

      setMessage("");
      setErrorMessage("");
      setRoundSending(true);

      if (!connectedWallet.signer) {
        throw new Error(
          "The connected wallet does not have an available signer."
        );
      }

      if (
        !(
          "modifyAndSignTransactions"
          in connectedWallet.signer
        )
      ) {
        throw new Error(
          "The connected wallet does not support transaction signing."
        );
      }

      const transactionBytes =
        Buffer.from(
          preparedRound.transaction,
          "base64"
        );

      const transactionCodec =
        getTransactionCodec();

      const kitTransaction =
        transactionCodec.decode(
          transactionBytes
        );

      console.log(
        "V2_DEVNET_ROUND_REQUESTING_WALLET_STANDARD_SIGNATURE",
        {
          wallet:
            connectedWallet.wallet.name,
          authority:
            connectedWallet.account.address,
        }
      );

      const signedTransactions =
        await connectedWallet.signer
          .modifyAndSignTransactions([
            kitTransaction,
          ]);

      const signedTransaction =
        signedTransactions[0];

      if (!signedTransaction) {
        throw new Error(
          "The wallet did not return a signed transaction."
        );
      }

      const signedTransactionBytes =
        transactionCodec.encode(
          signedTransaction
        );

      const signedTransactionBase64 =
        Buffer.from(
          signedTransactionBytes
        ).toString("base64");

      const sendResponse =
        await fetch(
          "/api/test/round/send",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify({
              transaction:
                signedTransactionBase64,
              blockhash:
                preparedRound.blockhash,
              lastValidBlockHeight:
                preparedRound
                  .lastValidBlockHeight,
            }),
          }
        );

      const sent: SendRoundResponse =
        await sendResponse.json();

      if (
        !sendResponse.ok ||
        !sent.ok ||
        !sent.signature
      ) {
        throw new Error(
          sent.error ||
          "Could not send the signed round transaction to Devnet."
        );
      }

      console.log(
        "V2_DEVNET_ROUND_WALLET_STANDARD_SENT",
        {
          signature:
            sent.signature,
          roundAddress:
            preparedRound.roundAddress,
        }
      );

      setRoundAddress(
        preparedRound.roundAddress
      );

      window.localStorage.setItem(
        activeRoundStorageKey(
          connectedWallet.account.address
        ),
        preparedRound.roundAddress
      );

      setWalletAddress(
        connectedWallet.account.address
      );

      setRoundId(
        preparedRound.roundId
      );

      setRoundClosingTime(
        preparedRound.closingTime
      );

      setRoundSignature(
        sent.signature
      );

      setPreparedRound(null);

      setMessage(
        "Test round created successfully on Solana Devnet."
      );

      await loadBalance(
        connectedWallet.account.address
      );

    } catch (error) {

      console.error(
        "V2_DEVNET_CREATE_ROUND_WALLET_STANDARD_ERROR",
        error
      );

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not create the Devnet round."
      );

    } finally {

      setRoundSending(false);

    }

  }

  async function submitPrediction() {

    if (!connectedWallet) {
      setErrorMessage(
        "Connect a compatible wallet first."
      );
      return;
    }

    if (!connectedWallet.signer) {
      setErrorMessage(
        "The connected wallet cannot sign transactions."
      );
      return;
    }

    if (
      !(
        "modifyAndSignTransactions"
        in connectedWallet.signer
      )
    ) {
      setErrorMessage(
        "The connected wallet does not support transaction signing."
      );
      return;
    }

    if (!roundAddress) {
      setErrorMessage(
        "Create a Devnet round first."
      );
      return;
    }

    if (
      !Number.isSafeInteger(points) ||
      points < 1 ||
      points > 10000
    ) {
      setErrorMessage(
        "PTS must be between 1 and 10,000."
      );
      return;
    }

    if (
      balance === null ||
      balance <= 0
    ) {
      setErrorMessage(
        "The wallet has no Devnet SOL."
      );
      return;
    }

    const userAddress =
      connectedWallet.account.address;

    try {

      setMessage("");
      setErrorMessage("");

      setPredictionAddress("");
      setPredictionSignature("");

      setPredictionPreparing(true);

      const prepareResponse =
        await fetch(
          "/api/test/prediction/prepare",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              round:
                roundAddress,

              user:
                userAddress,

              direction,

              points,
            }),
          }
        );

      const prepared: PreparePredictionResponse =
        await prepareResponse.json();

      if (
        !prepareResponse.ok ||
        !prepared.ok
      ) {

        if (
          prepared.code ===
          "V2_DEVNET_PROGRAM_NOT_DEPLOYED"
        ) {
          throw new Error(
            "The Memedictions program is not deployed on Devnet."
          );
        }

        throw new Error(
          prepared.error ||
          "Could not prepare the Devnet prediction."
        );
      }

      if (
        !prepared.transaction ||
        !prepared.blockhash ||
        prepared.lastValidBlockHeight ===
          undefined
      ) {
        throw new Error(
          "The prediction preparation response is incomplete."
        );
      }

      setPredictionPreparing(false);
      setPredictionSending(true);

      const transactionBytes =
        Buffer.from(
          prepared.transaction,
          "base64"
        );

      const transactionCodec =
        getTransactionCodec();

      const kitTransaction =
        transactionCodec.decode(
          transactionBytes
        );

      console.log(
        "V2_DEVNET_PREDICTION_REQUESTING_WALLET_STANDARD_SIGNATURE",
        {
          wallet:
            connectedWallet.wallet.name,
          user:
            userAddress,
          predictionAddress:
            prepared.predictionAddress,
        }
      );

      const signedTransactions =
        await connectedWallet.signer
          .modifyAndSignTransactions([
            kitTransaction,
          ]);

      const signedTransaction =
        signedTransactions[0];

      if (!signedTransaction) {
        throw new Error(
          "The wallet did not return a signed prediction transaction."
        );
      }

      const signedTransactionBytes =
        transactionCodec.encode(
          signedTransaction
        );

      const signedTransactionBase64 =
        Buffer.from(
          signedTransactionBytes
        ).toString("base64");

      console.log(
        "V2_DEVNET_PREDICTION_WALLET_STANDARD_SIGNED",
        {
          user:
            userAddress,
          predictionAddress:
            prepared.predictionAddress,
        }
      );

      const sendResponse =
        await fetch(
          "/api/test/prediction/send",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              transaction:
                signedTransactionBase64,

              blockhash:
                prepared.blockhash,

              lastValidBlockHeight:
                prepared.lastValidBlockHeight,
            }),
          }
        );

      const sent: SendPredictionResponse =
        await sendResponse.json();

      if (
        !sendResponse.ok ||
        !sent.ok ||
        !sent.signature
      ) {
        throw new Error(
          sent.error ||
          "Could not send the Devnet prediction transaction."
        );
      }

      setPredictionAddress(
        prepared.predictionAddress ||
        ""
      );

      setPredictionSignature(
        sent.signature
      );

      setMessage(
        "Prediction registered successfully on Solana Devnet."
      );

      await loadBalance(
        userAddress
      );

    } catch (error) {

      console.error(
        "V2_DEVNET_PREDICTION_WALLET_STANDARD_ERROR",
        error
      );

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not register the prediction."
      );

    } finally {

      setPredictionPreparing(false);
      setPredictionSending(false);

    }

  }

  /*

   * ===================================

   * RESOLVER RONDA

   * ===================================

   */

  async function resolveRound() {

    console.log(
      "MEMEDICTIONS_RESOLVE_ROUND_CLICKED",
      {
        connectedWallet:
          Boolean(connectedWallet),
        walletAddress,
        balance,
        roundAddress,
        closingPrice,
        closePreparing,
        closeSending,
      }
    );

    if (!connectedWallet) {
      setErrorMessage(
        "Connect a compatible wallet first."
      );
      return;
    }

    if (!connectedWallet.signer) {
      setErrorMessage(
        "The connected wallet cannot sign transactions."
      );
      return;
    }

    if (
      !(
        "modifyAndSignTransactions"
        in connectedWallet.signer
      )
    ) {
      setErrorMessage(
        "The connected wallet does not support transaction signing."
      );
      return;
    }

    if (!roundAddress) {
      setErrorMessage(
        "There is no Devnet round to resolve."
      );
      return;
    }

    if (
      !Number.isSafeInteger(closingPrice) ||
      closingPrice <= 0
    ) {
      setErrorMessage(
        "The closing price must be a positive integer."
      );
      return;
    }

    if (
      balance === null ||
      balance <= 0
    ) {
      setErrorMessage(
        "The wallet has no Devnet SOL."
      );
      return;
    }

    const authorityAddress =
      connectedWallet.account.address;

    try {

      setMessage("");
      setErrorMessage("");

      setResultAddress("");
      setResultSignature("");

      setClosePreparing(true);

      const prepareResponse =
        await fetch(
          "/api/test/round/close/prepare",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              round:
                roundAddress,

              authority:
                authorityAddress,

              closingPrice,
            }),
          }
        );

      const prepared: PrepareCloseResponse =
        await prepareResponse.json();

      if (
        !prepareResponse.ok ||
        !prepared.ok
      ) {

        if (
          prepared.code ===
          "V2_DEVNET_PROGRAM_NOT_DEPLOYED"
        ) {
          throw new Error(
            "The Memedictions program is not deployed on Devnet."
          );
        }

        if (
          prepared.code ===
          "ROUND_NOT_FINISHED"
        ) {
          throw new Error(
            "The round has not ended according to the Solana clock. Wait a few seconds and try again."
          );
        }

        if (
          prepared.code ===
          "ROUND_ALREADY_RESOLVED"
        ) {
          throw new Error(
            "This round has already been resolved on-chain."
          );
        }

        throw new Error(
          prepared.error ||
          "Could not prepare the Devnet resolution."
        );
      }

      if (
        !prepared.transaction ||
        !prepared.blockhash ||
        prepared.lastValidBlockHeight ===
          undefined ||
        !prepared.resultAddress
      ) {
        throw new Error(
          "The resolution response is incomplete."
        );
      }

      setClosePreparing(false);
      setCloseSending(true);

      const transactionBytes =
        Buffer.from(
          prepared.transaction,
          "base64"
        );

      const transactionCodec =
        getTransactionCodec();

      const kitTransaction =
        transactionCodec.decode(
          transactionBytes
        );

      console.log(
        "V2_DEVNET_CLOSE_REQUESTING_WALLET_STANDARD_SIGNATURE",
        {
          wallet:
            connectedWallet.wallet.name,
          authority:
            authorityAddress,
          resultAddress:
            prepared.resultAddress,
        }
      );

      const signedTransactions =
        await connectedWallet.signer
          .modifyAndSignTransactions([
            kitTransaction,
          ]);

      const signedTransaction =
        signedTransactions[0];

      if (!signedTransaction) {
        throw new Error(
          "The wallet did not return a signed resolution transaction."
        );
      }

      const signedTransactionBytes =
        transactionCodec.encode(
          signedTransaction
        );

      const signedTransactionBase64 =
        Buffer.from(
          signedTransactionBytes
        ).toString("base64");

      console.log(
        "V2_DEVNET_CLOSE_WALLET_STANDARD_SIGNED",
        {
          authority:
            authorityAddress,
          resultAddress:
            prepared.resultAddress,
        }
      );

      const sendResponse =
        await fetch(
          "/api/test/round/close/send",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              transaction:
                signedTransactionBase64,

              blockhash:
                prepared.blockhash,

              lastValidBlockHeight:
                prepared.lastValidBlockHeight,
            }),
          }
        );

      const sent: SendCloseResponse =
        await sendResponse.json();

      if (
        !sendResponse.ok ||
        !sent.ok ||
        !sent.signature
      ) {
        throw new Error(
          sent.error ||
          "Could not resolve the round on Devnet."
        );
      }

      setResultAddress(
        prepared.resultAddress
      );

      setResultSignature(
        sent.signature
      );

      setMessage(
        "Round resolved successfully on Solana Devnet."
      );

      await loadBalance(
        authorityAddress
      );

      await recoverDevnetState(
        roundAddress,
        authorityAddress
      );

      setNextRoundCountdown(5);

    } catch (error) {

      console.error(
        "V2_DEVNET_RESOLVE_WALLET_STANDARD_ERROR",
        error
      );

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not resolve the Devnet round."
      );

    } finally {

      setClosePreparing(false);
      setCloseSending(false);

    }

  }

  /*

   * ===================================

   * ESTADOS DERIVADOS

   * ===================================

   */

  const hasBalance =

    balance !== null &&

    balance > 0;

  const walletReady =

    pageMounted &&
    Boolean(
      connectedWallet?.account.address ||
      walletAddress
    );

  const roundReady =

    Boolean(

      roundAddress

    );

  const predictionReady =

    Boolean(

      predictionAddress

    );

  const resultReady =

    Boolean(

      resultAddress

    ) &&

    resolvedOutcome !==

      null;

  const remainingSeconds =

    roundClosingTime ===

    null

      ? null

      : Math.max(

          0,

          roundClosingTime -

            now

        );

  const roundExpired =

    roundClosingTime !==

      null &&

    remainingSeconds === 0;

  const resultVoid =

    resolvedOutcome ===

      "VOID";

  const userWon =

    resolvedOutcome !==

      null &&

    !resultVoid &&

    predictionReady &&

    direction ===

      resolvedOutcome;

  function formatRemainingTime(

    seconds: number

  ) {

    const minutes =

      Math.floor(

        seconds / 60

      );

    const rest =

      seconds % 60;

    return `${minutes}m ${rest

      .toString()

      .padStart(

        2,

        "0"

      )}s`;

  }

  /*

   * ===================================

   * UI

   * ===================================

   */

  const completedSteps = [
    walletReady,
    hasBalance,
    roundReady,
    predictionReady,
    resultReady,
    programDeployed,
  ].filter(Boolean).length;

  const totalSteps = 6;

  const flowCompleted =
    completedSteps === totalSteps;

  const progressPercent =
    (completedSteps / totalSteps) * 100;

  const cardStyle = {
    marginTop: 24,
    padding: 24,
    borderRadius: 20,
    border: "1px solid rgba(169, 139, 255, 0.22)",
    background: "linear-gradient(180deg, rgba(29, 23, 40, 0.96), rgba(20, 16, 30, 0.96))",
    boxShadow: "0 18px 50px rgba(0, 0, 0, 0.22)",
  } as const;

  const mutedTextStyle = {
    color: "#bbb2c8",
    lineHeight: 1.7,
  } as const;

  const monoBoxStyle = {
    marginTop: 10,
    padding: "12px 14px",
    borderRadius: 12,
    border: "1px solid rgba(169, 139, 255, 0.18)",
    background: "rgba(10, 8, 15, 0.55)",
    color: "#cbb9ff",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    fontSize: 13,
    overflowWrap: "anywhere",
  } as const;

  const inputStyle = {
    display: "block",
    width: "100%",
    padding: "13px 14px",
    marginTop: 8,
    boxSizing: "border-box",
    borderRadius: 12,
    border: "1px solid #4a395e",
    background: "#120f1a",
    color: "#ffffff",
    outline: "none",
  } as const;

  return (
    <main
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(circle at top, #281b3d 0%, #120f1a 38%, #0c0a11 100%)",
        color: "#ffffff",
        padding: "48px 20px 72px",
      }}
    >
      <div
        style={{
          maxWidth: 1040,
          margin: "0 auto",
        }}
      >
        <header
          style={{
            padding: "28px 28px 24px",
            borderRadius: 24,
            border: "1px solid rgba(169, 139, 255, 0.25)",
            background:
              "linear-gradient(135deg, rgba(38, 26, 58, 0.96), rgba(20, 16, 30, 0.96))",
            boxShadow: "0 24px 70px rgba(0, 0, 0, 0.28)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 16,
              alignItems: "flex-start",
              flexWrap: "wrap",
            }}
          >
            <div>
              <div
                style={{
                  color: "#a98bff",
                  fontWeight: 900,
                  fontSize: 12,
                  letterSpacing: ".16em",
                }}
              >
                 MEMEDICTIONS · HACKATHON DEVNET </div>

              <h1
                style={{
                  margin: "10px 0 8px",
                  fontSize: "clamp(32px, 6vw, 54px)",
                  lineHeight: 1,
                  letterSpacing: "-.03em",
                }}
              >
                 Predict. Sign. Verify on-chain. </h1>

              <p
                style={{
                  ...mutedTextStyle,
                  maxWidth: 760,
                  margin: 0,
                  fontSize: 16,
                  lineHeight: 1.6,
                }}
              >
                 Public Memedictions testing on Solana Devnet. Create a round, submit your prediction and verify the result directly on-chain. </p>

              <div
                style={{
                  marginTop: 14,
                  display: "flex",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    padding: "7px 10px",
                    borderRadius: 999,
                    background: "rgba(169,139,255,.10)",
                    border: "1px solid rgba(169,139,255,.28)",
                    color: "#c8b9ff",
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                  SOLANA DEVNET
                </span>

                <span
                  style={{
                    padding: "7px 10px",
                    borderRadius: 999,
                    background: "rgba(99,230,169,.08)",
                    border: "1px solid rgba(99,230,169,.22)",
                    color: "#8fffc9",
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                   TEST POINTS </span>

                <span
                  style={{
                    padding: "7px 10px",
                    borderRadius: 999,
                    background: "rgba(255,130,159,.08)",
                    border: "1px solid rgba(255,130,159,.22)",
                    color: "#ffabc0",
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                   NO REAL FUNDS </span>
              </div>
            </div>

            <div
              style={{
                padding: "10px 14px",
                borderRadius: 999,
                border: "1px solid #765425",
                background: "#2c2115",
                color: "#ffcf88",
                fontSize: 13,
                fontWeight: 800,
                whiteSpace: "nowrap",
              }}
            >
              {programDeployed
                  ? "DEVNET · Program deployed"
                  : "DEVNET · Program not deployed"}
            </div>
          </div>

          <div
            style={{
              marginTop: 24,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 12,
            }}
          >
            <div
              style={{
                padding: 16,
                borderRadius: 16,
                background: "rgba(8, 7, 12, 0.42)",
                border: "1px solid rgba(255,255,255,.06)",
              }}
            >
              <div style={{ color: "#8f879a", fontSize: 12 }}> NETWORK </div>
              <strong>Solana Devnet</strong>
            </div>

            <div
              style={{
                padding: 16,
                borderRadius: 16,
                background: "rgba(8, 7, 12, 0.42)",
                border: "1px solid rgba(255,255,255,.06)",
              }}
            >
              <div style={{ color: "#8f879a", fontSize: 12 }}> PROGRESS </div>
              <strong>{completedSteps}/{totalSteps}  steps completed </strong>
            </div>

            <div
              style={{
                padding: 16,
                borderRadius: 16,
                background: "rgba(8, 7, 12, 0.42)",
                border: "1px solid rgba(255,255,255,.06)",
              }}
            >
              <div style={{ color: "#8f879a", fontSize: 12 }}> ACTIVE </div>
              <strong>{market || "No market"}</strong>
            </div>

            <div
              style={{
                padding: 16,
                borderRadius: 16,
                background: "rgba(8, 7, 12, 0.42)",
                border: "1px solid rgba(255,255,255,.06)",
              }}
            >
              <div style={{ color: "#8f879a", fontSize: 12 }}> WALLET BALANCE · DEVNET </div>
              <strong>
                {balanceLoading
                  ? "Consultando..."
                  : balance === null
                  ? "Unavailable"
                  : `${balance.toFixed(4)} SOL`}
              </strong>
            </div>
          </div>

          <div
            style={{
              marginTop: 18,
              height: 8,
              borderRadius: 999,
              overflow: "hidden",
              background: "#0f0c16",
              border: "1px solid rgba(255,255,255,.05)",
            }}
          >
            <div
              style={{
                width: `${progressPercent}%`,
                height: "100%",
                borderRadius: 999,
                background: "linear-gradient(90deg, #7b61ff, #63e6a9)",
                transition: "width .3s ease",
              }}
            />
          </div>
        </header>

        <section style={cardStyle}>
          <div style={{ color: "#a98bff", fontWeight: 800, fontSize: 12 }}>
             HOW TO TEST MEMEDICTIONS </div>

          <h2 style={{ margin: "6px 0 8px" }}>
             Complete a market from start to finish </h2>

          <p style={{ ...mutedTextStyle, marginTop: 0 }}>
             Everything runs on Solana Devnet. PTS are test points with no monetary value. No real funds are used. </p>

          <div
            style={{
              marginTop: 18,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: 12,
            }}
          >
            {[
              ["01", "Connect your wallet", "Connect a Solana Devnet compatible wallet."],
              ["02", "Create a round", "Choose the market, duration and opening price."],
              ["03", "Predict", "Select UP or DOWN and assign test points."],
              ["04", "Wait for closing", "The round remains open until its closing time."],
              ["05", "Resolve", "Enter the closing price to calculate UP, DOWN or VOID."],
              ["06", "Verify", "Verify the result recorded on-chain."],
            ].map(([number, title, description]) => (
              <div
                key={number}
                style={{
                  padding: 16,
                  borderRadius: 14,
                  background: "rgba(8, 7, 12, 0.42)",
                  border: "1px solid rgba(255,255,255,.06)",
                }}
              >
                <div
                  style={{
                    color: "#a98bff",
                    fontSize: 12,
                    fontWeight: 900,
                  }}
                >
                  {number}
                </div>

                <div
                  style={{
                    marginTop: 6,
                    fontWeight: 800,
                  }}
                >
                  {title}
                </div>

                <div
                  style={{
                    marginTop: 6,
                    color: "#8f879a",
                    fontSize: 13,
                    lineHeight: 1.5,
                  }}
                >
                  {description}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section style={cardStyle}>
          <div
            style={{
              color: "#63e6a9",
              fontWeight: 900,
              fontSize: 12,
              letterSpacing: ".08em",
            }}
          >
             PUBLIC TESTING · SOLANA DEVNET </div>

          <h2 style={{ marginTop: 8 }}>
             How to test Memedictions </h2>

          <p style={mutedTextStyle}>
             This version is available for public testing. Everything runs on Solana Devnet and uses no real money. </p>

          <div
            style={{
              marginTop: 14,
              padding: "12px 14px",
              borderRadius: 12,
              background:
                "rgba(123, 97, 255, 0.10)",
              border:
                "1px solid rgba(123, 97, 255, 0.28)",
              color: "#ddd5ff",
              lineHeight: 1.6,
            }}
          >
            <strong> Recommended: </strong>{" "}
             use Solflare and make sure your wallet is connected to <strong>Solana Devnet</strong>  before signing. </div>

          <div
            style={{
              marginTop: 18,
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 12,
            }}
          >
            {[
              [
                "1",
                "Connect your wallet",
                "Use a Solana Wallet Standard compatible wallet.",
              ],
              [
                "2",
                "Get Devnet SOL",
                "You need a small amount of test SOL for network fees.",
              ],
              [
                "3",
                "Create a round",
                "Select the market, duration and opening price.",
              ],
              [
                "4",
                "Submit your prediction",
                "Choose UP or DOWN and assign test points.",
              ],
              [
                "5",
                "Wait and resolve",
                "After the round ends, enter the closing price and resolve it on-chain.",
              ],
              [
                "6",
                "Verify the result",
                "The round, prediction and resolution can be verified on Solana Explorer.",
              ],
            ].map(([number, title, description]) => (
              <div
                key={number}
                style={{
                  padding: 16,
                  borderRadius: 14,
                  background:
                    "rgba(12, 10, 17, 0.58)",
                  border:
                    "1px solid rgba(255,255,255,.07)",
                }}
              >
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 999,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "#7b61ff",
                    color: "#ffffff",
                    fontWeight: 900,
                    fontSize: 13,
                  }}
                >
                  {number}
                </div>

                <div
                  style={{
                    marginTop: 10,
                    fontWeight: 800,
                  }}
                >
                  {title}
                </div>

                <div
                  style={{
                    marginTop: 6,
                    color: "#8f879a",
                    fontSize: 13,
                    lineHeight: 1.5,
                  }}
                >
                  {description}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              marginTop: 16,
              display: "flex",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <a
              href="https://faucet.solana.com/"
              target="_blank"
              rel="noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "11px 16px",
                borderRadius: 12,
                border: "1px solid #7b61ff",
                background: "#7b61ff",
                color: "#ffffff",
                fontWeight: 800,
                textDecoration: "none",
              }}
            >
               Get Devnet SOL ↗ </a>
          </div>

          <div
            style={{
              marginTop: 18,
              padding: 14,
              borderRadius: 12,
              background:
                "rgba(99, 230, 169, 0.08)",
              border:
                "1px solid rgba(99, 230, 169, 0.22)",
              color: "#d9fff0",
              lineHeight: 1.6,
            }}
          >
            <strong> Important: </strong>{" "}
             PTS are test points with no monetary value. This demo does not transfer real tokens or real money. Devnet SOL is only used to pay test transaction fees. </div>

          <p
            style={{
              ...mutedTextStyle,
              marginTop: 14,
              marginBottom: 0,
            }}
          >
             This version is still in development. If you encounter any issues while testing, your feedback is welcome. </p>
        </section>

        <section style={cardStyle}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ color: "#a98bff", fontWeight: 800, fontSize: 12 }}>
                 OVERALL STATUS </div>
              <h2 style={{ margin: "6px 0 0" }}> Devnet checklist </h2>
            </div>

            <span
              style={{
                padding: "8px 12px",
                borderRadius: 999,
                color: flowCompleted ? "#63e6a9" : "#bbb2c8",
                background: flowCompleted ? "#14251f" : "#15111d",
                border: flowCompleted
                  ? "1px solid #376e59"
                  : "1px solid #4a395e",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              {flowCompleted ? "Flow completed" : "Preparing tests"}
            </span>
          </div>

          <div
            style={{
              marginTop: 18,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 10,
            }}
          >
            {[
              [walletReady, "Wallet connected"],
              [hasBalance, "Devnet SOL available"],
              [roundReady, "Devnet round created"],
              [predictionReady, "Prediction registered"],
              [resultReady, "Round resolved"],
              [programDeployed, "Memedictions program deployed"],
            ].map(([ready, label]) => (
              <div
                key={String(label)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "11px 12px",
                  borderRadius: 12,
                  background: ready
                    ? "rgba(20, 37, 31, 0.72)"
                    : "rgba(12, 10, 17, 0.6)",
                  border: ready
                    ? "1px solid rgba(99, 230, 169, .25)"
                    : "1px solid rgba(255,255,255,.05)",
                }}
              >
                <span>{ready ? "✓" : "○"}</span>
                <span style={{ color: ready ? "#d9fff0" : "#bbb2c8" }}>
                  {label}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section style={cardStyle}>
          <div style={{ color: "#a98bff", fontWeight: 800, fontSize: 12 }}>
             STEP 1 </div>
          <h2 style={{ marginTop: 6 }}>Wallet</h2>
          <p style={mutedTextStyle}>
             Your wallet signs each transaction directly on Solana Devnet. </p>

          {walletAddress && (
            <>
              <div style={monoBoxStyle}>
                {walletAddress}
              </div>

              <div
                style={{
                  marginTop: 14,
                  display: "flex",
                  gap: 10,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <strong>
                  {balanceLoading
                    ? "Retrieving balance..."
                    : balance === null
                    ? "Balance unavailable"
                    : `${balance.toFixed(6)} SOL Devnet`}
                </strong>

                <button
                  type="button"
                  onClick={() =>
                    void loadBalance(
                      connectedWallet?.account.address
                    )
                  }
                  disabled={balanceLoading}
                  style={{
                    padding: "9px 12px",
                    borderRadius: 10,
                    border: "1px solid #4a395e",
                    background: "#181321",
                    color: "#ffffff",
                  }}
                >
                   Refresh balance </button>
              </div>
            </>
          )}

          <div
            style={{
              marginTop: 24,
              paddingTop: 20,
              borderTop:
                "1px solid rgba(255,255,255,.08)",
            }}
          >
            <div
              style={{
                color: "#63e6a9",
                fontWeight: 900,
                fontSize: 12,
                letterSpacing: ".08em",
              }}
            >
               SOLANA WALLET </div>

            <p
              style={{
                ...mutedTextStyle,
                marginTop: 8,
              }}
            >
               Connect a Wallet Standard compatible wallet to sign directly on Solana Devnet. </p>

            <WalletStandardPanel />
          </div>
        </section>

        <section style={cardStyle}>
          <div style={{ color: "#a98bff", fontWeight: 800, fontSize: 12 }}>
             STEP 2 </div>
          <h2 style={{ marginTop: 6 }}> Create a test round </h2>
          <p style={mutedTextStyle}>
             Define the market, duration and opening price. Your wallet signs the V2 round transaction and records it on Solana Devnet. </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 16,
              marginTop: 18,
            }}
          >
            <label>
              <span style={{ fontWeight: 700 }}> Market </span>
              <input
                value={market}
                onChange={(event) => setMarket(event.target.value.toUpperCase())}
                disabled={roundReady}
                style={inputStyle}
              />
            </label>

            <label>
              <span style={{ fontWeight: 700 }}> Duration </span>
              <select
                value={durationSeconds}
                onChange={(event) => setDurationSeconds(Number(event.target.value))}
                disabled={roundReady}
                style={inputStyle}
              >
                <option value={120}> 2 minutes </option>
                <option value={180}> 3 minutes </option>
                <option value={300}> 5 minutes </option>
              </select>
            </label>

            <label>
              <span style={{ fontWeight: 700 }}> Opening price </span>
              <input
                type="number"
                min={1}
                step={1}
                value={openingPrice}
                onChange={(event) =>
                  setOpeningPrice(Number(event.target.value))
                }
                disabled={roundReady}
                style={inputStyle}
              />
            </label>
          </div>

          <button
            type="button"
            onClick={
              preparedRound
                ? signPreparedRound
                : createRound
            }
            disabled={
              roundReady ||
              roundPreparing ||
              roundSending
            }
            style={{
              marginTop: 20,
              padding: "12px 18px",
              borderRadius: 12,
              border: "1px solid #7b61ff",
              background: roundReady ? "#1b3028" : "#7b61ff",
              color: "#ffffff",
              fontWeight: 800,
              opacity:
                roundReady || roundPreparing || roundSending
                  ? 0.55
                  : 1,
            }}
          >
            {roundPreparing
              ? "Preparing round..."
              : roundSending
              ? "Signing and sending..."
              : roundReady
              ? "✓ Round created"
              : preparedRound
              ? "Sign with wallet"
              : "Prepare round"}
          </button>

          {roundAddress && (
            <div style={{ marginTop: 20 }}>
              <strong>Round PDA</strong>
              <div style={monoBoxStyle}>{roundAddress}</div>
              <a
                href={explorerAccountUrl(roundAddress)}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: "inline-block",
                  marginTop: 8,
                  color: "#a98bff",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                 View Round PDA on Solana Explorer ↗ </a>

              {roundId && (
                <p style={{ ...mutedTextStyle, marginBottom: 0 }}>
                  Round ID: <strong style={{ color: "#ffffff" }}>{roundId}</strong>
                </p>
              )}
            </div>
          )}

          {roundSignature && (
            <div style={{ marginTop: 16 }}>
              <p style={{ ...mutedTextStyle, margin: 0 }}>
                 ✓ Creation registered on Solana Devnet. </p>
              <a
                href={explorerTransactionUrl(roundSignature)}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: "inline-block",
                  marginTop: 8,
                  color: "#a98bff",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                 View creation on Solana Explorer ↗ </a>
            </div>
          )}
        </section>

        <section style={cardStyle}>
          <div style={{ color: "#a98bff", fontWeight: 800, fontSize: 12 }}>
             STEP 3 </div>
          <h2 style={{ marginTop: 6 }}> Prediction </h2>
          <p style={mutedTextStyle}>
             Choose a direction and assign test points. No real tokens or money are transferred. </p>

          {!roundReady && (
            <div
              style={{
                marginTop: 14,
                padding: 12,
                borderRadius: 12,
                background: "#15111d",
                color: "#bbb2c8",
                border: "1px solid #332940",
              }}
            >
               Create a test round first. </div>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 12,
              marginTop: 18,
            }}
          >
            <button
              type="button"
              onClick={() => setDirection("SUBE")}
              disabled={predictionReady}
              style={{
                padding: "14px 12px",
                borderRadius: 12,
                border:
                  direction === "SUBE"
                    ? "2px solid #63e6a9"
                    : "1px solid #4a395e",
                background:
                  direction === "SUBE" ? "#14251f" : "#15111d",
                color: direction === "SUBE" ? "#8fffc9" : "#ffffff",
                fontWeight: 900,
              }}
            >
               ↑ UP </button>

            <button
              type="button"
              onClick={() => setDirection("BAJA")}
              disabled={predictionReady}
              style={{
                padding: "14px 12px",
                borderRadius: 12,
                border:
                  direction === "BAJA"
                    ? "2px solid #ff829f"
                    : "1px solid #4a395e",
                background:
                  direction === "BAJA" ? "#2d1821" : "#15111d",
                color: direction === "BAJA" ? "#ffabc0" : "#ffffff",
                fontWeight: 900,
              }}
            >
               ↓ DOWN </button>
          </div>

          <label style={{ display: "block", marginTop: 18 }}>
            <span style={{ fontWeight: 700 }}> Test points </span>
            <input
              type="number"
              min={1}
              max={10000}
              value={points}
              disabled={predictionReady}
              onChange={(event) => setPoints(Number(event.target.value))}
              style={inputStyle}
            />
          </label>

          <button
            type="button"
            onClick={submitPrediction}
            disabled={
              !walletReady ||
              !hasBalance ||
              !roundReady ||
              predictionReady ||
              predictionPreparing ||
              predictionSending
            }
            style={{
              marginTop: 20,
              padding: "12px 18px",
              borderRadius: 12,
              border: "1px solid #7b61ff",
              background: predictionReady ? "#1b3028" : "#7b61ff",
              color: "#ffffff",
              fontWeight: 800,
              opacity:
                !walletReady ||
                !hasBalance ||
                !roundReady ||
                predictionPreparing ||
                predictionSending
                  ? 0.55
                  : 1,
            }}
          >
            {predictionPreparing
              ? "Preparing prediction..."
              : predictionSending
              ? "Signing and sending..."
              : predictionReady
              ? "✓ Prediction registered"
              : "Submit prediction"}
          </button>

          {predictionAddress && (
            <div style={{ marginTop: 20 }}>
              <strong>Prediction PDA</strong>
              <div style={monoBoxStyle}>{predictionAddress}</div>
              <a
                href={explorerAccountUrl(predictionAddress)}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: "inline-block",
                  marginTop: 8,
                  color: "#a98bff",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                 View Prediction PDA on Solana Explorer ↗ </a>

              <div
                style={{
                  marginTop: 12,
                  display: "flex",
                  gap: 16,
                  flexWrap: "wrap",
                  color: "#bbb2c8",
                }}
              >
                <span>
                   Direction: <strong style={{ color: "#ffffff" }}>{direction === "SUBE" ? "UP" : direction === "BAJA" ? "DOWN" : direction}</strong>
                </span>
                <span>
                   Test points: <strong style={{ color: "#ffffff" }}>{points} PTS</strong>
                </span>
              </div>
            </div>
          )}

          {predictionSignature && (
            <div style={{ marginTop: 16 }}>
              <p style={{ ...mutedTextStyle, margin: 0 }}>
                 ✓ Prediction registered on Solana Devnet. </p>
              <a
                href={explorerTransactionUrl(predictionSignature)}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: "inline-block",
                  marginTop: 8,
                  color: "#a98bff",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                 View prediction on Solana Explorer ↗ </a>
            </div>
          )}
        </section>

        <section style={cardStyle}>
          <div style={{ color: "#a98bff", fontWeight: 800, fontSize: 12 }}>
             STEP 4 </div>
          <h2 style={{ marginTop: 6 }}> Wait / Resolve </h2>

          {!roundReady && <p style={mutedTextStyle}> No test round exists yet. </p>}

          {roundReady && !roundExpired && (
            <div
              style={{
                marginTop: 12,
                padding: 18,
                borderRadius: 16,
                background: "#111a18",
                border: "1px solid #29463b",
              }}
            >
              <strong style={{ color: "#8fffc9" }}> Round open </strong>

              {remainingSeconds !== null && (
                <p style={{ marginBottom: 8 }}>
                   Approximate time remaining: {" "}
                  <strong style={{ color: "#63e6a9", fontSize: 20 }}>
                    {formatRemainingTime(remainingSeconds)}
                  </strong>
                </p>
              )}

              <p style={{ ...mutedTextStyle, marginBottom: 0 }}>
                 The resolution endpoint uses the Solana Devnet clock as the final authority for round timing. </p>
            </div>
          )}

          {roundReady && roundExpired && !resultReady && (
            <>
              <div
                style={{
                  marginTop: 12,
                  padding: 14,
                  borderRadius: 12,
                  border: "1px solid #765425",
                  background: "#2c2115",
                  color: "#ffcf88",
                  fontWeight: 700,
                }}
              >
                 The round is ready to resolve. </div>

              <div
                style={{
                  marginTop: 16,
                }}
              >
                <label>
                  <span style={{ fontWeight: 700 }}>
                     Closing price </span>

                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={closingPrice}
                    onChange={(event) =>
                      setClosingPrice(Number(event.target.value))
                    }
                    style={inputStyle}
                  />
                </label>

                <p
                  style={{
                    ...mutedTextStyle,
                    marginTop: 10,
                    marginBottom: 0,
                  }}
                >
                   The round authority enters the closing price manually. Memedictions compares it with the opening price to calculate UP, DOWN or VOID. This demo does not use an automatic price oracle. </p>
              </div>

              <button
                type="button"
                onClick={resolveRound}
                disabled={
                  !walletReady ||
                  !hasBalance ||
                  closePreparing ||
                  closeSending
                }
                style={{
                  marginTop: 20,
                  padding: "12px 18px",
                  borderRadius: 12,
                  border: "1px solid #7b61ff",
                  background: "#7b61ff",
                  color: "#ffffff",
                  fontWeight: 800,
                  opacity:
                    !walletReady || !hasBalance || closePreparing || closeSending
                      ? 0.55
                      : 1,
                }}
              >
                {closePreparing
                  ? "Preparing resolution..."
                  : closeSending
                  ? "Signing and sending..."
                  : "Resolve round on Devnet"}
              </button>
            </>
          )}

          {resultReady && (
            <div
              style={{
                marginTop: 12,
                padding: 14,
                borderRadius: 12,
                background: "#14251f",
                border: "1px solid #376e59",
                color: "#8fffc9",
                fontWeight: 800,
              }}
            >
               ✓ Round resolved on-chain. </div>
          )}
        </section>

        <section
          style={{
            ...cardStyle,
            border: resultReady
              ? resultVoid
                ? "1px solid #6b6380"
                : userWon
                  ? "1px solid #376e59"
                  : "1px solid #82465a"
              : cardStyle.border,
            background: resultReady
              ? resultVoid
                ? "linear-gradient(180deg, #201d29, #15131c)"
                : userWon
                  ? "linear-gradient(180deg, #14251f, #101b17)"
                  : "linear-gradient(180deg, #2d1821, #1d1117)"
              : cardStyle.background,
          }}
        >
          <div style={{ color: "#a98bff", fontWeight: 800, fontSize: 12 }}>
             STEP 5 </div>
          <h2 style={{ marginTop: 6 }}> Result </h2>

          {!resultReady ? (
            <p style={mutedTextStyle}>
               The result will appear here once the test round has been resolved on Devnet. </p>
          ) : (
            <>
              {predictionReady ? (
                <h3
                  style={{
                    fontSize: 34,
                    marginBottom: 12,
                    color: resultVoid
                      ? "#b9a7ff"
                      : userWon
                        ? "#63e6a9"
                        : "#ff829f",
                  }}
                >
                  {resultVoid
                    ? "— VOID —"
                    : userWon
                      ? "✓ CORRECT PREDICTION"
                      : "✕ INCORRECT PREDICTION"}
                </h3>
              ) : (
                <h3> Round completed </h3>
              )}

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: 12,
                  marginTop: 16,
                }}
              >
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: "rgba(0,0,0,.18)",
                  }}
                >
                  <div style={{ color: "#8f879a", fontSize: 12 }}>
                     OFFICIAL RESULT </div>
                  <strong>{resolvedOutcome === "SUBE" ? "UP" : resolvedOutcome === "BAJA" ? "DOWN" : resolvedOutcome}</strong>
                </div>

                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: "rgba(0,0,0,.18)",
                  }}
                >
                  <div style={{ color: "#8f879a", fontSize: 12 }}>
                     OPENING PRICE </div>
                  <strong>{openingPrice}</strong>
                </div>

                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: "rgba(0,0,0,.18)",
                  }}
                >
                  <div style={{ color: "#8f879a", fontSize: 12 }}>
                     CLOSING PRICE </div>
                  <strong>{closingPrice}</strong>
                </div>

                {predictionReady && (
                  <>
                    <div
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: "rgba(0,0,0,.18)",
                      }}
                    >
                      <div style={{ color: "#8f879a", fontSize: 12 }}>
                         YOUR PREDICTION </div>
                      <strong>{direction === "SUBE" ? "UP" : direction === "BAJA" ? "DOWN" : direction}</strong>
                    </div>

                    <div
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: "rgba(0,0,0,.18)",
                      }}
                    >
                      <div style={{ color: "#8f879a", fontSize: 12 }}>
                         TEST POINTS </div>
                      <strong>{points} PTS</strong>
                    </div>
                  </>
                )}
              </div>

              {resultAddress && (
                <div style={{ marginTop: 20 }}>
                  <strong>RoundResult PDA</strong>
                  <div style={monoBoxStyle}>{resultAddress}</div>
                  <a
                    href={explorerAccountUrl(resultAddress)}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-block",
                      marginTop: 8,
                      color: "#a98bff",
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                     View RoundResult on Solana Explorer ↗ </a>
                </div>
              )}

              {resultSignature && (
                <div style={{ marginTop: 16 }}>
                  <p style={{ ...mutedTextStyle, margin: 0 }}>
                     ✓ Resolution registered on Solana Devnet. </p>
                  <a
                    href={explorerTransactionUrl(resultSignature)}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-block",
                      marginTop: 8,
                      color: "#a98bff",
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                     View resolution on Solana Explorer ↗ </a>
                </div>
              )}

              {nextRoundCountdown !== null && (
                <div
                  style={{
                    marginTop: 20,
                    padding: 16,
                    borderRadius: 14,
                    border: "1px solid rgba(169,139,255,.35)",
                    background: "rgba(169,139,255,.08)",
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      color: "#a98bff",
                      fontSize: 12,
                      fontWeight: 800,
                      letterSpacing: ".08em",
                    }}
                  >
                     NEXT ROUND </div>

                  <div
                    style={{
                      marginTop: 6,
                      fontSize: 24,
                      fontWeight: 900,
                    }}
                  >
                     New round in {nextRoundCountdown}…
                  </div>

                  <div
                    style={{
                      marginTop: 6,
                      color: "#8f879a",
                      fontSize: 13,
                    }}
                  >
                     Your wallet will remain connected. </div>
                </div>
              )}

              <p style={{ ...mutedTextStyle, marginTop: 20, marginBottom: 0 }}>
                 PTS are test points with no monetary value. No real tokens or funds are transferred. </p>
            </>
          )}
        </section>

        {balance === 0 && (
          <div
            style={{
              marginTop: 24,
              padding: 16,
              borderRadius: 14,
              border: "1px solid #765425",
              background: "#2c2115",
              color: "#ffcf88",
            }}
          >
             Your wallet has no Devnet SOL available. You need a small amount of test SOL for transaction fees in this demo. Devnet SOL has no monetary value. </div>
        )}

        {message && (
          <div
            role="status"
            style={{
              marginTop: 24,
              padding: 16,
              borderRadius: 14,
              border: "1px solid #376e59",
              background: "#14251f",
              color: "#b8f8d9",
            }}
          >
            {message}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            style={{
              marginTop: 24,
              padding: 16,
              borderRadius: 14,
              border: "1px solid #82465a",
              background: "#2d1821",
              color: "#ffb0c3",
            }}
          >
            {errorMessage}
          </div>
        )}
      </div>
    </main>
  );
}