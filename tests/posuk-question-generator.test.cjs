const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {generateComprehensionItems}=require('../backend/functions/comprehension-generator.cjs');
async function generate(items,opts={}){
 const out=await generateComprehensionItems({posukText:'ויבאו שני המלאכים סדמה בערב',posukTranslation:'The two angels came to Sedom in the evening.'},{apiKey:'test',...opts,
 fetch:async(_,o)=>{
  const body=JSON.parse(o.body);
  // Match the provider's supported structured-output subset.
  assert.ok(!JSON.stringify(body.output_config.format.schema).includes('maxItems'));
  if(opts.seen)opts.seen.push(body);
  const value=body.max_tokens===1200?{approvedIndices:items.map((_,i)=>i)}:{items};
  return {ok:true,json:async()=>({content:[{type:'text',text:JSON.stringify(value)}]})};
 }});
 return {statusCode:out.status,value:out.body};
}
test('index.js uses this generator for the first set of a posuk',()=>{
 assert.match(fs.readFileSync('backend/functions/index.js','utf8'),/generateComprehensionItems\(req\.body \|\| \{\}, \{ apiKey: ANTHROPIC_API_KEY\.value\(\), reference: fetchPosukPracticeTorahUmesorahReference \}\)/);
});
test('Redo tells the AI which questions the class already has',async()=>{
 const seen=[];await generate([{question:'Who came?',sourceFact:'f',expectedAnswer:'a',answerHebrewPhrases:['שני המלאכים']}],{seen,avoidQuestions:['Where did they come?']});
 assert.match(seen[0].messages[0].content,/Do not repeat[\s\S]*- Where did they come\?/);
});
test('question generation returns phrases mapped to actual button positions after review',async()=>{
 const res=await generate([{question:'Who came to Sedom?',sourceFact:'The two angels came.',expectedAnswer:'The two angels',answerHebrewPhrases:['שני המלאכים']}]);
 assert.equal(res.statusCode,200);
 assert.equal(JSON.stringify(res.value.items[0].answerWordSets),'[[1,2]]');
});
test('no verified questions is a retryable failure rather than a cacheable success',async()=>{
 const res=await generate([]);assert.equal(res.statusCode,422);assert.ok(res.value.error);
});
