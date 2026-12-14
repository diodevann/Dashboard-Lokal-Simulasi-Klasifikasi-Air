// Mengubah data Firebase menjadi bentuk yang dipakai tampilan. Dashboard tidak menghitung klasifikasi ML.
export const LABELS = Object.freeze({NORMAL:'Normal',ALIRAN_MASUK_TINGGI:'Aliran Tinggi',TERSUMBAT:'Tersumbat'});
const valid = v => typeof v==='number' && Number.isFinite(v);
const object = v => v!==null && typeof v==='object' && !Array.isArray(v);
export function field(o, path){return path ? path.split('.').reduce((v,k)=>object(v)?v[k]:undefined,o) : undefined;}
function get(o,map,key,aliases=[]){return map?.[key] ? field(o,map[key]) : aliases.map(k=>field(o,k)).find(v=>v!==undefined && v!==null);}
function number(v){return valid(v)?v:null;}
function nonnegative(v){return valid(v)&&v>=0?v:null;}
function bool(v){return typeof v==='boolean'?v:null;}
function bounded(v,max){return valid(v)&&v>=0&&v<=max?v:null;}
function text(v){return typeof v==='string'&&v.trim()?v.trim().slice(0,200):null;}
export function timestamp(v,now=Date.now()){
  let n=null;
  if(valid(v))n=v>=1e12?v:v>=1e9?v*1000:null;
  else if(typeof v==='string'&&/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/i.test(v))n=Date.parse(v);
  return valid(n)&&n>0&&n<=now+60000?n:null;
}
export function reading(o,cfg={}){
  if(!object(o))return null;
  const m=cfg.fields?.reading, g=(k,a)=>get(o,m,k,a);
  const t=timestamp(g('timestamp',['timestamp','timestamp_ms','sensorTimestamp','processed_at','processedAt']));
  if(t===null)return null;
  const upstream=nonnegative(g('upstreamCm',['upstreamCm','level_hulu_cm']));
  const downstream=nonnegative(g('downstreamCm',['downstreamCm','level_hilir_cm']));
  const scale=cfg.levelUnit==='mm'?0.1:1;
  const r={timestamp:t,inletLpm:nonnegative(g('inletLpm',['inletLpm','flow_in_lpm','q_in'])),outletLpm:nonnegative(g('outletLpm',['outletLpm','flow_out_lpm','q_out'])),upstreamCm:upstream===null?null:upstream*scale,downstreamCm:downstream===null?null:downstream*scale,
    pumpOn:bool(g('pumpOn',['pumpOn','pump_on'])),floatSafe:bool(g('floatSafe',['floatSafe','float_safe'])),hardwareMode:text(g('hardwareMode',['hardwareMode','hardware_mode','mode'])),hardwareCondition:text(g('hardwareCondition',['hardwareCondition','hardware_condition','kondisi'])),sessionId:text(g('sessionId',['sessionId','session_id'])),sensorValid:bool(g('sensorValid',['sensorValid','sensor_valid'])),pumpDutyPct:bounded(g('pumpDutyPct',['pumpDutyPct','pump_duty_pct','pompa_pct']),100),gateOpenPct:bounded(g('gateOpenPct',['gateOpenPct','gate_open_pct','pintu_pct']),100),wifiRssi:number(g('wifiRssi',['wifiRssi','wifi_rssi','rssi'])),uptimeSec:nonnegative(g('uptimeSec',['uptimeSec','uptime_s'])),source:text(g('source',['source','data_source']))};
  // Missing validity is not confirmation of validity. Do not show a prediction as sensor data.
  if(![r.inletLpm,r.outletLpm,r.upstreamCm,r.downstreamCm,r.pumpOn,r.floatSafe,r.hardwareMode,r.hardwareCondition,r.sensorValid].some(v=>v!==null))return null;
  return r;
}
export function label(v){
  if(typeof v!=='string')return null;
  const k=v.trim().toUpperCase().replace(/[ -]+/g,'_');
  return ({NORMAL:'NORMAL',ALIRAN_TINGGI:'ALIRAN_MASUK_TINGGI',ALIRAN_MASUK_TINGGI:'ALIRAN_MASUK_TINGGI',TERSUMBAT:'TERSUMBAT',SUMBATAN:'TERSUMBAT'})[k]??null;
}
export function prediction(o,cfg={},mode='firebase'){
  if(!object(o))return null;
  const g=(k,a)=>get(o,cfg.fields?.prediction,k,a);
  const t=timestamp(g('timestamp',['timestamp','predictionTimestamp','prediction_timestamp','timestamp_ms']));
  const l=label(g('label',['label','prediction','prediksi','predicted_class','classification','kelas']));
  const source=text(g('source',['source','prediction_source']));
  if(!t||!l|| (mode!=='demo' && source && /demo|simul|mock|example/i.test(source)))return null;
  // Provenance is supplied by the configured prediction node; absent source remains unknown.
  const p=number(g('confidence',['confidence','probability','probabilitas']));
  const prob=p===null?null:p/(cfg.confidenceUnit==='percent'?100:1);
  const probabilities={}; const reported=g('probabilities',['probabilities','class_probabilities','probabilitas_kelas']); if(object(reported)) for(const [name,value] of Object.entries(reported)){const key=label(name), n=number(value);const p=n===null?null:n/(cfg.confidenceUnit==='percent'?100:1);if(key&&p!==null&&p>=0&&p<=1)probabilities[key]=p;}
  return {probabilities,timestamp:t,sourceTimestamp:timestamp(g('sourceTimestamp',['sourceTimestamp','source_timestamp','sensorTimestamp'])),label:l,source:source||(mode==='demo'?'demo':null),modelVersion:text(g('modelVersion',['modelVersion','model_version'])),confidence:prob!==null&&prob>=0&&prob<=1?prob:null};
}
export function records(v,fn){return (Array.isArray(v)?v:object(v)?Object.values(v):[]).map(fn).filter(Boolean).sort((a,b)=>a.timestamp-b.timestamp);}
export function health(o,cfg={}){
  if(!object(o))return null;
  const g=(k,a)=>get(o,cfg.fields?.health,k,a);
  return {timestamp:timestamp(g('timestamp',['lastSeen','timestamp','last_seen'])),esp32Online:bool(g('esp32Online',['esp32Online','hardwareOnline','esp32_online'])),mqttConnected:bool(g('mqttConnected',['mqttConnected','mqtt_connected'])),inferenceOnline:bool(g('inferenceOnline',['inferenceOnline','inference_online']))};
}
export function log(o,cfg={}){if(!object(o))return null; const g=(k,a)=>get(o,cfg.fields?.log,k,a),t=timestamp(g('timestamp',['timestamp','timestamp_ms'])),message=text(g('message',['message','event','detail']));return t&&message?{timestamp:t,message,level:text(g('level',['level','severity']))}:null;}
export function freshness(r,ms,now=Date.now()){return !r?'missing':now-r.timestamp>ms?'stale':'fresh';}
export function metrics(r){const {inletLpm:i,outletLpm:o,upstreamCm:u,downstreamCm:d}=r||{};return {ratio:valid(i)&&valid(o)&&i>0.05?o/i*100:null,flowGap:valid(i)&&valid(o)?i-o:null,levelGap:valid(u)&&valid(d)?u-d:null};}
