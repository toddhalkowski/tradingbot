import WebSocket from "ws";
import { env } from "../src/config/env.js";
import { parsePumpPortalDiscoveryEvent } from "../src/integrations/pumpPortal/pumpPortalTypes.js";

if (!env.pumpPortalApiKey) throw new Error("PUMPPORTAL_API_KEY is missing");
const socket=new WebSocket(`${env.pumpPortalWebSocketUrl}?api-key=${encodeURIComponent(env.pumpPortalApiKey)}`);
let messages=0,newTokens=0,migrations=0;
const finish=(ok:boolean,error?:string)=>{
  console.log(JSON.stringify({ok,messages,newTokens,migrations,error}));
  socket.close();
  process.exitCode=ok?0:1;
};
const timeout=setTimeout(()=>finish(messages>0,messages>0?undefined:"No messages received within 15 seconds"),15_000);
socket.on("open",()=>{
  socket.send(JSON.stringify({method:"subscribeNewToken"}));
  socket.send(JSON.stringify({method:"subscribeMigration"}));
});
socket.on("message",data=>{
  messages+=1;
  const parsed=parsePumpPortalDiscoveryEvent(JSON.parse(data.toString()));
  if(parsed?.eventType==="NEW_TOKEN") newTokens+=1;
  if(parsed?.eventType==="MIGRATION") migrations+=1;
  if(newTokens>=2){clearTimeout(timeout);finish(true);}
});
socket.on("error",()=>{clearTimeout(timeout);finish(false,"WebSocket connection failed");});
