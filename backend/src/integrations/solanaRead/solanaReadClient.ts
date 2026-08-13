// Provider-neutral runtime entry point. The legacy QuickNode module remains as
// a compatibility implementation until old imports and environment names have
// aged out of deployed configurations.
export { quickNodeClient as solanaReadClient } from "../quicknode/quickNodeClient.js";
