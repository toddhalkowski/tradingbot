import { walletEdgeExperimentService } from "../services/walletEdgeExperimentService.js";
import { logger } from "../utils/logger.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";

export function startWalletEdgeExperimentWorker() {
  let running=false;
  const run=async()=>{ if(running)return; running=true; await runtimeSafetyService.heartbeat("wallet-edge-experiment","RUNNING").catch(()=>undefined); try{const result=await walletEdgeExperimentService.evaluateDue();await runtimeSafetyService.heartbeat("wallet-edge-experiment","OK",result).catch(()=>undefined);}catch(error){await runtimeSafetyService.heartbeat("wallet-edge-experiment","ERROR",{error:error instanceof Error?error.message:String(error)}).catch(()=>undefined);logger.warn("[WALLET_EDGE_EVALUATION_FAILED]",{error:error instanceof Error?error.message:String(error)});}finally{running=false;} };
  void run();
  setInterval(()=>void run(),60_000);
}
