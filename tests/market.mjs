import path from 'node:path'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
function seed(f){
 const examples={
  '.git/HEAD':'ref: refs/heads/main\n','.git/refs/heads/main':'a'.repeat(40)+'\n',
  '.github/workflows/ci.yml':'jobs:\n  deploy:\n    needs: build\n',
  'src/main.ts':'import foo from "bar";\nexport function main(){} // TODO',
  'src/also.ts':'import foo from "bar";\nexport function main(){} // TODO',
  'main.test.ts':'test("one")',
  'README.md':'# Install\n[link](missing.md)','CHANGELOG.md':'## v1',
  'SKILL.md':'---\nname: build\ndescription: test\n---\n',
  'package.json':{name:'demo',dependencies:{react:'^19'}},
  'analysis.ipynb':{cells:[{cell_type:'code',source:['print(3)'],execution_count:1}]},
  'data.csv':'x,y\n"ab,cd",\n','events.jsonl':'{"a":1}\n{"b":3}\n','config.yaml':'name: demo',
  'Cargo.toml':'[dependencies]\nserde="1"','pom.xml':'<project><dependency><artifactId>spring</artifactId></dependency></project>',
  'change.patch':'--- a/main\n+++ b/main\n-abc\n+def','Dockerfile':'FROM scratch AS base\nEXPOSE 8080',
  'compose.yaml':'services:\n  web:\n    image: demo','k8s.yaml':'kind: Pod\nmetadata:\n  name: a',
  'Makefile':'all: test\n','main.tf':'resource "aws_instance" "web" {}',
  'openapi.yaml':'paths:\n  /items:\n    get:\n      operationId: listItems','schema.graphql':'type User { id: ID }',
  'service.proto':'service Hello { }','postman.json':{item:[{name:'demo',request:{method:'POST'}}]},
  'traffic.har':{log:{entries:[{response:{status:202},time:34}]}},'schema.sql':'CREATE TABLE table1(id INTEGER);',
  'schema.prisma':'model User { }','migrations/001.sql':'SELECT 1;',
  'index.html':'<title>Demo</title><h2>Heading</h2><img src="a.png">','theme.css':'a { color:var(--missing) }',
  'en.json':{ok:'ok'},'vi.json':{no:'không'},'icon.svg':'<svg width="20" height="10"><path/></svg>',
  'icon.png':Buffer.from('89504e470d0a1a0a0000000d49484452000000200000002008','hex'),
  'sitemap.xml':'<urlset><url><loc>https://example.org/test</loc></url></urlset>',
  'manifest.webmanifest':{name:'demo',display:'fullscreen'},'tokens.json':{size:{$type:'number',$value:3}},
  'coverage/lcov.info':'SF:main.ts\nLF:2\nLH:1\nend_of_record',
  'junit.xml':'<testsuite><testcase name="A"><failure/></testcase></testsuite>','app.log':'ERROR abc',
  'trace.json':{traceEvents:[{name:'x',dur:1200}]},'bench.json':{benchmarks:[{name:'demo',stats:{median:32,mean:50}}]},
  'ui.snap':'exports["ui 1"] = "abc";','tsconfig.json':{compilerOptions:{strict:true}},
  'package-lock.json':{packages:{'node_modules/test':{version:'1'}}},'pyproject.toml':'[project]\ndependencies=["requests>=2"]',
  'go.mod':'module project/demo\nrequire x/net v1.0.0','App.csproj':'<Project><PackageReference Include="SQLite" Version="1"/></Project>',
  'composer.json':{require:{php:'8'}},'Gemfile':"gem 'test'",'Package.resolved':{pins:[{identity:'demo',state:{version:'1.0'}}]},
  'pubspec.yaml':'dependencies:\n  flutter: any','build.gradle':'implementation "org.demo:app:1.2"',
  'map.geojson':{type:'Point',coordinates:[106.7,10.8]},'feed.xml':'<rss><item><title>Demo</title></item></rss>',
  'events.ics':'BEGIN:VEVENT\nSUMMARY:Demo\nEND:VEVENT','module.wasm':Buffer.from('0061736d01000000','hex')
 }
 for(const [file,value] of Object.entries(examples)){
  const full=path.join(f.root,file)
  fs.mkdirSync(path.dirname(full),{recursive:true})
  fs.writeFileSync(full,typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value))
 }
 const db=new DatabaseSync(path.join(f.root,'app.db'))
 db.exec('CREATE TABLE users (id INTEGER)');db.close()
 const zip=spawnSync(f.env.FLEDGENT_PYTHON||(process.platform==='win32'?'python':'python3'),['-ISB','-c',`
import zipfile
for name,docs in {
'data.zip':{'hello.txt':'Hello'},
'spec.docx':{'word/document.xml':'<w:document><w:p><w:r><w:t>Document</w:t></w:r></w:p></w:document>'},
'data.xlsx':{'xl/workbook.xml':'<workbook><sheet name="sales"/></workbook>','xl/worksheets/sheet1.xml':'<worksheet><row><c r="A1"><v>42</v></c></row></worksheet>'},
'demo.pptx':{'ppt/slides/slide1.xml':'<p:sld><a:t>Slides</a:t></p:sld>'},
'book.epub':{'OEBPS/chapter.xhtml':'<html><body><p>Hello</p></body></html>'}
}.items():
 with zipfile.ZipFile(name,'w',zipfile.ZIP_DEFLATED) as z:
  for file,text in docs.items(): z.writestr(file,text)
`],{cwd:f.root,env:f.env})
 assert.equal(zip.status,0,String(zip.stderr))
}
export async function checkCatalog(f){
 seed(f)
 const rows=f.run('mcp','list').routes.filter(r=>r.origin==='builtin')
 assert.equal(rows.length,91)
 assert.equal(new Set(rows.map(r=>r.tool)).size,91)
 assert.ok(rows.every(x=>!x.enabled))
 // Batch-grant only to the synthetic test agent. Separate tests cover individual approval.
 const db=new DatabaseSync(path.join(f.env.FLEDGENT_HOME,'agents.db'))
 const a=JSON.parse(db.prepare('select body from agents').get().body)
 a.routeKeys=rows.map(r=>r.key)
 db.prepare('UPDATE agents SET body=?').run(JSON.stringify(a));db.close()
 const expected={git_refs:'aaaa',search_code:'main.ts',junit_results:'failure',sqlite_schema:'users',api_routes:'listItems',png_dimensions:'32',xlsx_rows:'42',docx_text:'Document',pptx_slides:'Slides',line_coverage:'50',calculate:'96',maven_artifacts:'spring',csv_profile:'empty',broken_links:'missing.md',go_modules:'x/net',url_parts:'page',file_outline:'export function main',read_symbol:'TODO',symbol_uses:'src/main.ts',condense_log:'ERROR abc',token_cost:'estimatedTokens',search_sections:'README.md',read_section:'missing.md'}
 // Several sessions share the work, because each call starts programs of its own.
 const left=[...rows]
 await Promise.all(Array.from({length:6},async()=>{
  const {bash,close}=await f.launch('claude')
  for(let r=left.shift();r;r=left.shift())await check(bash,r)
  await close()
 }))
 async function check(bash,r){
  const out=await bash('freehand mcp tools '+r.name+' '+r.tool)
  const [schema]=JSON.parse(out)
  assert.equal(schema.name,r.tool)
  const args=Object.fromEntries(Object.entries(schema.inputSchema.properties).map(([k,v])=>[k,v.examples[0]]))
  const response=await bash('freehand mcp call '+r.name+' '+r.tool+" '"+JSON.stringify(args)+"'")
  assert.ok(response&&!['{}','[]','null'].includes(response),r.name+' '+response)
  if(expected[r.tool])assert.ok(response.includes(expected[r.tool]),r.name+' '+response)
 }
 const {bash,close}=await f.launch('claude')
 for(const file of ['../other','.env','.git/HEAD','/etc/hosts']){
  await bash("freehand mcp call repo-json json_value '"+JSON.stringify({path:file,pointer:'/x'})+"'",true)
 }
 await bash("freehand mcp call repo-calc calculate '{\"expression\":\"process.exit()\"}'",true)
 await close()
}
