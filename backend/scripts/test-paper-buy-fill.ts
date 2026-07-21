import { getPaperTradingConfig } from "../src/config/paperTradingConfig.js";
import { simulatePaperBuyFill } from "../src/services/paperTrading/paperFillSimulator.js";
import { paperPairFixture } from "./test-paper-trading-fixtures.js";

const fill = simulatePaperBuyFill(paperPairFixture, 10, getPaperTradingConfig());
if (fill.fillPriceUsd <= paperPairFixture.priceUsd!) throw new Error("Buy fill should include positive slippage.");
if (fill.feeUsd <= 0) throw new Error("Buy fill should include a simulated fee.");
if (fill.tokenAmount <= 0) throw new Error("Buy fill should create simulated token amount.");
console.log(JSON.stringify(fill, null, 2));
console.log("✅ Paper buy fill applies live-price style slippage and fees without real execution");
