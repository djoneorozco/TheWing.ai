import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../PCSUnited-Analysis/connected.js',import.meta.url),'utf8');
const fn=source.slice(source.indexOf('  function companionTakeaways('),source.indexOf('  function labelFor('));
function send({origin='https://orozcorealty.webflow.io',pending=false,data=null}={}){
 const messages=[];
 const sandbox={parentOrigin:origin,revision:3,sequence:8,packet:data,document:{documentElement:{classList:{contains:()=>pending}}},parent:{postMessage:(...args)=>messages.push(args)},wholeMoney:n=>'$'+n.toLocaleString('en-US')};
 vm.runInNewContext(fn+';companionTakeaways()',sandbox);return messages;
}
const result={planning:{conclusion:'Calculated conclusion',health:{reason:'Calculated reason',status:'stable'},homeRange:{lower:200000,upper:240000},stressTest:{active:true,tested:{housingMonthly:1500,expensesMonthly:900}}}};
test('TOR opening uses engine text, revision and tested amounts; PCSU receives no new presentation message',()=>{
 const [[m,origin]]=send({data:result});assert.equal(origin,'https://orozcorealty.webflow.io');assert.equal(m.revision,3);assert.equal(m.sequence,8);
 assert.match(m.text,/temporary budget test/);assert.match(m.text,/Calculated conclusion/);assert.match(m.text,/\$200,000 to \$240,000/);assert.match(m.text,/not loan approval/);
 assert.equal(m.stressTest.housingMonthly,1500);
 assert.equal(send({origin:'https://pcs-united-com.webflow.io',data:result}).length,0);
});
test('pending and missing calculations clear the summary and temporary test',()=>{
 for(const params of [{pending:true,data:result},{data:null}]){const [[m]]=send(params);assert.equal(m.text,null);assert.equal(m.stressTest,null);}
});
test('native embed is valid JavaScript and remains under Webflow size limit',()=>{
 const html=fs.readFileSync(new URL('../Webflow/TOR-Analysis-Elena.html',import.meta.url),'utf8');
 assert(html.length<50000);for(const [,script]of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(script);
});
