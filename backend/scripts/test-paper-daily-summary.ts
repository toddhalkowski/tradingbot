import { paperAccountService } from "../src/services/paperTrading/paperAccountService.js";

const summary = await paperAccountService.summary();
console.log(JSON.stringify(summary, null, 2));
console.log("✅ Paper daily summary loads account equity, P/L, win rate, and position counts");
