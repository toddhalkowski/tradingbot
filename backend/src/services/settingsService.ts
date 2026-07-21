import type { Settings } from "../../../shared/types.js";
import { mockRepository } from "./mockRepository.js";

export const settingsService = {
  getSettings: () => mockRepository.settings(),
  updateSettings: (input: Partial<Settings>) => mockRepository.updateSettings(input)
};
