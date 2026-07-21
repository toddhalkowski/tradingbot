import { notificationService } from "../services/notificationService.js";

export const notificationWorker = {
  sendTokenAlert(tokenAddress: string) {
    return notificationService.sendTokenAlert(tokenAddress, { backgroundSave: true });
  }
};
