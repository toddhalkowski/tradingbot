import { paperTradeEventRepository } from "../../db/repositories/paperTradeEventRepository.js";

export const paperTradeEventService = {
  create: paperTradeEventRepository.create,
  list: paperTradeEventRepository.list
};
