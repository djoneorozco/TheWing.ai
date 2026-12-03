import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const origin='https://pcs-united-com.webflow.io';
test('mortgage transport accepts only its trusted parent and returns current state',()=>{
 const listeners={},sent=[],parent={postMessage:(data,target)=>sent.push({data,target})};
 let snapshot={revision:1,status:'ready',ready:true,totalMonthlyHousingCost:1901.73};
 const window={parent,PCSUnitedMilitaryMortgage:{getInputs:()=>snapshot},addEventListener:(name,fn)=>listeners[name]=fn};
 vm.runInNewContext(fs.readFileSync(new URL('../Military-Mortgage/budget-bridge.js',import.meta.url),'utf8'),{window,parent,document:{referrer:origin+'/financial-guidance'},location:{hostname:'thewing.netlify.app'},URL});
 assert.equal(sent.length,2);assert.equal(sent[0].target,origin);
 const data={source:'pcsu-finance-host',version:1,type:'pcsu:mortgage-budget-request'};
 listeners.message({source:parent,origin:'https://evil.example',data});listeners.message({source:{},origin,data});assert.equal(sent.length,2);
 snapshot={revision:2,status:'loading',ready:false};listeners['pcsunited:financial-input-updated']();assert.equal(sent.at(-1).data.snapshot.ready,false);
 listeners.message({source:parent,origin,data});assert.equal(sent.length,4);
});
test('host rejects other frames, stale mortgage results and noncontract results',()=>{
 const listeners={},sent=[],mortgageWindow={postMessage(){}},budgetWindow={postMessage:data=>sent.push(data)};
 const elements={'pcsu-budget-frame':{dataset:{},contentWindow:budgetWindow,addEventListener(){}},'pcsu-mortgage-frame':{contentWindow:mortgageWindow,addEventListener(){}}};
 const window={addEventListener:(name,fn)=>listeners[name]=fn,PCSU_FINANCIAL_INCOME:{getSnapshot:()=>({complete:true,grossMonthlyIncome:8000,netMonthlyIncome:null,monthlySavingsContributions:0,sources:[]})}};
 const document={getElementById:id=>elements[id],readyState:'complete'};
 const code=fs.readFileSync(new URL('../Webflow/financial-guidance-budget.html',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0];vm.runInNewContext(code,{window,document,Number,Array,Object});
 const snapshot={revision:2,ready:true,status:'ready',mortgageEstimate:{ok:true,contract:'military-mortgage-v1',monthly:{totalHousing:1901.73}}};
 const data={source:'pcsu-mortgage-budget',version:1,type:'pcsu:mortgage-budget-state',snapshot};
 const message={origin:'https://thewing.netlify.app',source:mortgageWindow,data};
 const before=sent.length;listeners.message({...message,source:{}});listeners.message({...message,origin:'https://evil.example'});assert.equal(sent.length,before);
 listeners.message(message);assert.equal(sent.at(-1).mortgage.amount,1901.73);
 listeners.message({...message,data:{...data,snapshot:{...snapshot,revision:1}}});assert.equal(sent.length,before+1);
 listeners.message({...message,data:{...data,snapshot:{revision:3,ready:false,status:'loading'}}});assert.equal(sent.at(-1).mortgage.amount,null);
 listeners.message({...message,data:{...data,snapshot:{...snapshot,revision:4,mortgageEstimate:{ok:true,contract:'wrong',monthly:{totalHousing:1}}}}});assert.equal(sent.at(-1).mortgage.amount,null);
});
test('host fits only trusted dashboard sizes and supports growth and shrink',()=>{
 const listeners={},sent=[],frameListeners={},windowRef={postMessage:data=>sent.push(data)};
 const frame={dataset:{},style:{height:'900px'},contentWindow:windowRef,addEventListener:(name,fn)=>frameListeners[name]=fn};
 const window={addEventListener:(name,fn)=>listeners[name]=fn};
 const document={getElementById:id=>id==='pcsu-budget-frame'?frame:null,readyState:'complete'};
 const code=fs.readFileSync(new URL('../Webflow/financial-guidance-budget.html',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0];
 vm.runInNewContext(code,{window,document,Number,Array,Object});
 assert.equal(sent.at(-1).type,'pcsu:finance-request-size');
 const data={source:'pcsu-finance',version:1,type:'pcsu:finance-resize',height:700.2};
 const message={origin:'https://thewing.netlify.app',source:windowRef,data};
 for(const invalid of [{...message,source:{}},{...message,origin:'https://evil.example'},{...message,data:{...data,source:'wrong'}},{...message,data:{...data,version:2}},...[-1,0,NaN,Infinity,30001,'700',null].map(height=>({...message,data:{...data,height}}))])listeners.message(invalid);
 assert.equal(frame.style.height,'900px');
 listeners.message(message);assert.equal(frame.style.height,'701px');
 listeners.message({...message,data:{...data,height:1400}});assert.equal(frame.style.height,'1400px');
 listeners.message({...message,data:{...data,height:650}});assert.equal(frame.style.height,'650px');
 frameListeners.load();assert.equal(sent.at(-1).type,'pcsu:finance-request-size');
});

test('reserve host sends current assets independently of income completeness and never treats blanks as zero',()=>{
 const listeners={},sent=[],loads={},mortgageWindow={postMessage:(data,target)=>sent.push({data,target,frame:'mortgage'})},budgetWindow={postMessage:(data,target)=>sent.push({data,target,frame:'budget'})};
 const elements={'pcsu-budget-frame':{contentWindow:budgetWindow,addEventListener:(name,fn)=>loads.budget=fn},'pcsu-mortgage-frame':{contentWindow:mortgageWindow,addEventListener:(name,fn)=>loads.mortgage=fn}};
 let value=null;
 const window={addEventListener:(name,fn)=>listeners[name]=fn,PCSU_FINANCIAL_INCOME:{getSnapshot:()=>({complete:false,capitalReservesTotal:value})}};
 const document={getElementById:id=>elements[id],readyState:'complete'};
 const code=fs.readFileSync(new URL('../Webflow/financial-reserves-bridge.js',import.meta.url),'utf8');
 vm.runInNewContext(code,{window,document});
 assert.equal(sent.length,2);assert.equal(sent[0].data.capitalReservesTotal,null);
 for(value of [12000,25000.75,0,null]){
  listeners['pcsu:financial-income-change']();
  assert.equal(sent.at(-1).data.capitalReservesTotal,value);
  assert.equal(sent.at(-2).data.capitalReservesTotal,value);
  assert.equal(sent.at(-1).target,'https://thewing.netlify.app');
 }
 for(value of [-1,'15000',Infinity,1000001]){listeners['pcsu:financial-income-change']();assert.equal(sent.at(-1).data.capitalReservesTotal,null);}
 value=12345.67;loads.mortgage();assert.equal(sent.at(-2).data.capitalReservesTotal,value);
 const request={origin:'https://thewing.netlify.app',source:budgetWindow,data:{source:'pcsu-finance',version:1,type:'pcsu:reserves-request'}};
 const before=sent.length;
 listeners.message({...request,origin:'https://evil.example'});listeners.message({...request,source:{}});assert.equal(sent.length,before);
 listeners.message(request);assert.equal(sent.length,before+2);
 assert.ok(sent.at(-1).data.revision>sent[0].data.revision);
 vm.runInNewContext(code,{window,document});assert.equal(sent.length,before+2,'duplicate installation is harmless');
});

test('mortgage accepts current funds only from a trusted parent with fresh reserve revisions',()=>{
 const listeners={},received=[],sent=[],parent={postMessage:(data,target)=>sent.push({data,target})};
 const window={parent,PCSUnitedMilitaryMortgage:{getInputs:()=>({ready:true}),setCapitalReserves:value=>received.push(value)},addEventListener:(name,fn)=>listeners[name]=fn};
 vm.runInNewContext(fs.readFileSync(new URL('../Military-Mortgage/budget-bridge.js',import.meta.url),'utf8'),{window,parent,document:{referrer:origin+'/financial-guidance'},location:{hostname:'thewing.netlify.app'},URL});
 assert.equal(sent.at(-1).data.type,'pcsu:reserves-request');
 const message={source:parent,origin,data:{source:'pcsu-finance-host',version:1,type:'pcsu:reserves-context',revision:1,capitalReservesTotal:12000}};
 listeners.message({...message,origin:'https://evil.example'});listeners.message({...message,source:{}});assert.equal(received.length,0);
 listeners.message(message);listeners.message(message);assert.deepEqual(received,[12000]);
 for(const [revision,capitalReservesTotal] of [[2,25000.75],[3,0],[4,null]])listeners.message({...message,data:{...message.data,revision,capitalReservesTotal}});
 assert.deepEqual(received,[12000,25000.75,0,null]);
 listeners.message(message);assert.equal(received.length,4);
 for(const capitalReservesTotal of [-1,'0',undefined,1000001,NaN])listeners.message({...message,data:{...message.data,revision:5,capitalReservesTotal}});
 assert.equal(received.length,4);
});
