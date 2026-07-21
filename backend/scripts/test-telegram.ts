import { notificationService } from "../src/services/notificationService.js";

const result = await notificationService.sendTelegramTest();

if (!result.ok) {
  console.error(`Telegram test failed: ${result.errorMessage ?? "Unknown error"}`);
  process.exit(1);
}

console.log(`Telegram response time: ${result.telegramResponseTimeMs} ms`);
