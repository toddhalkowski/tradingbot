import { getBuyStrategyConfig } from "../src/config/buyStrategyConfig.js";
import { smartWalletConfirmationService } from "../src/services/buyStrategy/smartWalletConfirmationService.js";

const tokenAddress = process.argv[2] ?? "BuySignalToken111111111111111111111111111111";
const confirmation = await smartWalletConfirmationService.getForToken(tokenAddress, getBuyStrategyConfig());

console.log(JSON.stringify(confirmation, null, 2));

if (!["none", "weak", "confirmed", "strong"].includes(confirmation.confirmationLevel)) {
  throw new Error("Invalid smart-wallet confirmation level.");
}

console.log("✅ Smart-wallet confirmation query returned a valid shape");
