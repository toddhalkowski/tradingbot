import "../src/config/env.js";
import { quickNodeClient } from "../src/integrations/quicknode/quickNodeClient.js";

const status = await quickNodeClient.getHealthStatus();
console.log(JSON.stringify(status, null, 2));
