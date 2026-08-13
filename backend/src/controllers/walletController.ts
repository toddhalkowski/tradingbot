import type { RequestHandler } from "express";
import { walletService } from "../services/walletService.js";
import { walletTrackingService } from "../services/walletTrackingService.js";
import { walletBackfillService } from "../services/walletBackfillService.js";
import { solanaReadClient } from "../integrations/solanaRead/solanaReadClient.js";
import { getSolanaReadHealth } from "../integrations/quicknode/quickNodeHealth.js";
import { isValidSolanaAddress, normalizeSolanaAddress } from "../utils/solanaAddress.js";
import { trackedWalletRepository, mapTrackedWallet } from "../db/repositories/trackedWalletRepository.js";
import { walletCandidateService } from "../services/walletCandidateService.js";
import { walletRankingService } from "../services/walletRankingService.js";
import { walletRebalanceService } from "../services/walletRebalanceService.js";
import { smartWalletDiscoveryService } from "../services/smartWalletDiscoveryService.js";
import { walletEdgeExperimentService } from "../services/walletEdgeExperimentService.js";
import { walletEdgePromotionService } from "../services/walletEdgePromotionService.js";

export const getWallets: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await walletService.getWallets());
  } catch (error) {
    next(error);
  }
};

export const getTopWallets: RequestHandler = async (_req, res, next) => {
  try {
    const wallets = await trackedWalletRepository.top();
    res.json(wallets.map(mapTrackedWallet));
  } catch (error) {
    next(error);
  }
};

export const getCandidateWallets: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await walletCandidateService.list());
  } catch (error) {
    next(error);
  }
};

export const getWalletRankings: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await walletRankingService.getRankings());
  } catch (error) {
    next(error);
  }
};

export const rebalanceWallets: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await walletRebalanceService.rebalance());
  } catch (error) {
    next(error);
  }
};

export const getWalletById: RequestHandler = async (req, res, next) => {
  try {
    const detail = await walletService.getWalletDetail(String(req.params.id));
    if (!detail) {
      res.status(404).json({ error: "Wallet not found." });
      return;
    }
    res.json(detail);
  } catch (error) {
    next(error);
  }
};

export const addWallet: RequestHandler = async (req, res, next) => {
  try {
    const wallet = await walletTrackingService.addWallet({
      name: String(req.body.name ?? "Tracked Wallet"),
      address: String(req.body.address ?? ""),
      label: req.body.label ? String(req.body.label) : undefined,
      notes: req.body.notes ? String(req.body.notes) : undefined,
      backfill: req.body.backfill !== false
    });
    res.status(201).json(wallet);
  } catch (error) {
    next(error);
  }
};

export const updateWallet: RequestHandler = async (req, res, next) => {
  try {
    const wallet = await walletTrackingService.updateWallet(String(req.params.id), {
      name: req.body.name ? String(req.body.name) : undefined,
      label: req.body.label ? String(req.body.label) : undefined,
      notes: req.body.notes ? String(req.body.notes) : undefined,
      isActive: typeof req.body.isActive === "boolean" ? req.body.isActive : undefined
    });
    if (!wallet) {
      res.status(404).json({ error: "Wallet not found." });
      return;
    }
    res.json(wallet);
  } catch (error) {
    next(error);
  }
};

export const deactivateWallet: RequestHandler = async (req, res, next) => {
  try {
    const wallet = await walletTrackingService.deactivateWallet(String(req.params.id));
    if (!wallet) {
      res.status(404).json({ error: "Wallet not found." });
      return;
    }
    res.json(wallet);
  } catch (error) {
    next(error);
  }
};

export const pinWallet: RequestHandler = async (req, res, next) => {
  try {
    const wallet = await trackedWalletRepository.pin(String(req.params.id));
    if (!wallet) {
      res.status(404).json({ error: "Wallet not found." });
      return;
    }
    res.json(mapTrackedWallet(wallet));
  } catch (error) {
    next(error);
  }
};

export const unpinWallet: RequestHandler = async (req, res, next) => {
  try {
    const wallet = await trackedWalletRepository.unpin(String(req.params.id));
    if (!wallet) {
      res.status(404).json({ error: "Wallet not found." });
      return;
    }
    res.json(mapTrackedWallet(wallet));
  } catch (error) {
    next(error);
  }
};

export const blacklistWallet: RequestHandler = async (req, res, next) => {
  try {
    const wallet = await trackedWalletRepository.blacklist(String(req.params.id));
    if (!wallet) {
      res.status(404).json({ error: "Wallet not found." });
      return;
    }
    res.json(mapTrackedWallet(wallet));
  } catch (error) {
    next(error);
  }
};

export const addCandidateWallet: RequestHandler = async (req, res, next) => {
  try {
    const candidate = await walletCandidateService.add({
      address: String(req.body.address ?? ""),
      source: req.body.source ? String(req.body.source) : "manual",
      sourceTokenMint: req.body.sourceTokenMint ? String(req.body.sourceTokenMint) : null,
      sourcePairAddress: req.body.sourcePairAddress ? String(req.body.sourcePairAddress) : null
    });
    res.status(201).json(candidate);
  } catch (error) {
    next(error);
  }
};

export const discoverSmartWallets: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await smartWalletDiscoveryService.discoverCandidateWalletsFromDex());
  } catch (error) {
    next(error);
  }
};

export const evaluateCandidateWallets: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await walletCandidateService.evaluateStoredCandidates());
  } catch (error) {
    next(error);
  }
};

export const backfillWallet: RequestHandler = async (req, res, next) => {
  try {
    res.json(await walletBackfillService.backfillWallet(String(req.params.id), {
      limit: req.body.limit ? Number(req.body.limit) : undefined
    }));
  } catch (error) {
    next(error);
  }
};

export const getWalletEvents: RequestHandler = async (req, res, next) => {
  try {
    const detail = await walletTrackingService.getWalletDetail(String(req.params.id));
    if (!detail) {
      res.status(404).json({ error: "Wallet not found." });
      return;
    }
    res.json(detail.recentEvents);
  } catch (error) {
    next(error);
  }
};

export const getWalletTransactions: RequestHandler = async (req, res, next) => {
  try {
    const detail = await walletTrackingService.getWalletDetail(String(req.params.id));
    if (!detail) {
      res.status(404).json({ error: "Wallet not found." });
      return;
    }
    res.json(detail.recentTransactions);
  } catch (error) {
    next(error);
  }
};

export const getWalletHoldings: RequestHandler = async (req, res, next) => {
  try {
    const detail = await walletTrackingService.getWalletDetail(String(req.params.id));
    if (!detail) {
      res.status(404).json({ error: "Wallet not found." });
      return;
    }
    res.json(detail.currentHoldings);
  } catch (error) {
    next(error);
  }
};

export const getWalletTrackingStatus: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await getSolanaReadHealth());
  } catch (error) {
    next(error);
  }
};

export const testSolanaWallet: RequestHandler = async (req, res, next) => {
  try {
    const address = normalizeSolanaAddress(String(req.body.address ?? ""));
    if (!isValidSolanaAddress(address)) {
      res.status(400).json({ error: "Invalid Solana wallet address." });
      return;
    }
    if (!solanaReadClient.isConfigured()) {
      res.status(503).json({ error: "Solana read RPC is not configured." });
      return;
    }

    const [solBalance, tokenAccounts, signatures] = await Promise.all([
      solanaReadClient.getBalance(address, { priority: "QUALIFIED_WALLET" }),
      solanaReadClient.getTokenAccountsByOwner(address, { priority: "QUALIFIED_WALLET" }),
      solanaReadClient.getSignaturesForAddress(address, { limit: 5, priority: "QUALIFIED_WALLET" })
    ]);
    const latestTransaction = signatures[0] ? await solanaReadClient.getTransaction(signatures[0].signature, { priority: "QUALIFIED_WALLET" }) : null;

    if (req.body.save === true) {
      const wallet = await walletTrackingService.addWallet({
        name: String(req.body.name ?? "Tracked Wallet"),
        address,
        label: req.body.label ? String(req.body.label) : undefined,
        notes: req.body.notes ? String(req.body.notes) : undefined
      });
      res.json({ saved: true, wallet, solBalance, tokenAccountCount: tokenAccounts.value.length, signatures, latestTransactionPreview: latestTransaction });
      return;
    }

    res.json({
      saved: false,
      address,
      solBalance,
      tokenAccountCount: tokenAccounts.value.length,
      signatures,
      latestTransactionPreview: latestTransaction
    });
  } catch (error) {
    next(error);
  }
};

export const testQuickNodeWallet = testSolanaWallet;

export const getWalletEdgeExperiment: RequestHandler = async (_req,res,next)=>{
  try{res.json({evidenceVersion:"prospective-wallet-edge-v1",strategyInfluenceAllowed:false,wallets:await walletEdgeExperimentService.summary()});}catch(error){next(error);}
};

export const approveWalletEdgePromotion: RequestHandler = async (req,res,next)=>{
  try{
    res.json(await walletEdgePromotionService.approve(String(req.params.id),String(req.body?.approvedBy??"owner"),req.body?.notes?String(req.body.notes):undefined));
  }catch(error){next(error);}
};
