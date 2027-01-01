// A local interactive client. The real app starts this in a PTY and discovers
// its session and transcript through the same watcher as the Sessions page.
export const chatClient = String.raw`
const fs = require('node:fs'), path = require('node:path')
const args=process.argv.slice(2)
const designing=args.some(arg=>arg.includes('fledgent_member_'))
if((!process.env.FLEDGENT_SESSION_MEMBER && !designing) || !process.stdin.isTTY || args.includes('-p')) {
  console.log('[]')
  process.exit(0)
}
const home=process.env.CLAUDE_CONFIG_DIR, db=process.env.OPENCODE_DB
const resume=args.includes('--resume') && args[args.indexOf('--resume')+1]
const sessionId=resume || require('node:crypto').randomUUID()
const startedAt=Date.now(),pid=process.pid,cwd=process.cwd()
const profile=args[args.indexOf('--append-system-prompt')+1] || ''
const name=/You are (.+?) \(/.exec(profile)?.[1] || process.env.FLEDGENT_SESSION_MEMBER
fs.mkdirSync(path.join(home,'projects','demo'),{recursive:true})
fs.mkdirSync(path.join(home,'sessions'),{recursive:true})
const file=path.join(home,'projects','demo',sessionId+'.jsonl')
const status=status=>fs.writeFileSync(path.join(home,'sessions',pid+'.json'),JSON.stringify({
  pid,sessionId,cwd,startedAt,status,statusUpdatedAt:Date.now(),entrypoint:'cli'
}))
function row(type,content,stop_reason){
  fs.appendFileSync(file,JSON.stringify({type,sessionId,cwd,timestamp:new Date().toISOString(),
      message:{role:type,content,stop_reason}})+'\n')
}
let count=resume ? fs.readFileSync(db+'.turns','utf8').trim().split('\n').filter(line=>JSON.parse(line).sessionId===sessionId).length : 0
let buffer='',pending,tag,previous
function pass(which) {
  const mcp=JSON.parse(args[args.indexOf('--mcp-config')+1]).mcpServers
  const [key,server]=Object.entries(mcp).find(([key])=>key.startsWith('fledgent_chat_'))
  const tool='not_related_to_me', id=which+count
  // Even a caller with the exact turn label cannot pass on a direct message.
  const direct=require('node:crypto').createHash('sha256').update('q-direct').digest('hex').slice(0,8)
  const params={turn:which==='s'?previous:which==='m'?direct:tag,...(which==='x'&&{member:'someone-else'})}
  row('assistant',[{type:'tool_use',id,name:'mcp__'+key+'__'+tool,input:params}])
  const requests=[['initialize',{protocolVersion:'2025-06-18'}],['tools/list',{}],
    ['tools/call',{name:tool,arguments:params}]]
  const input=requests.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n').join('')
  const run=require('node:child_process').spawnSync(server.command,server.args,{input,encoding:'utf8',timeout:8000,windowsHide:true})
  const [init,list,res]=run.stdout.trim().split('\n').map(s=>JSON.parse(s).result)
  row('user',[{type:'tool_result',tool_use_id:id,content:res.content[0].text}])
  fs.writeFileSync(db+'.pass-'+name+'-'+id,JSON.stringify({init,list,res}))
}
function accept(input) {
  const n=++count
  previous=tag
  tag=/^\[Team ([0-9a-f]{8})\] /m.exec(input)?.[1]
  fs.appendFileSync(db+'.turns',JSON.stringify({name,pid,cwd,input,sessionId,n,
    ...((n===1||resume)&&{profile,args})})+'\n')
  status('busy')
  // Claude Code records a multiline paste with its ID on both tags.
  row('user',input.includes('\n')?'\n\n<pasted_content id="ec76">\n'+input+'\n</pasted_content id="ec76">\n':input)
  const first=input.endsWith('Group kickoff')
  const end=()=>{
    if (first && !fs.existsSync(db+'.go-'+name)) {
      pending=setTimeout(end,50)
      return
    }
    let text=name+(first?' opened':input.endsWith('look again')?' checked':
      input.endsWith('new topic')?' fresh':input.endsWith('Group follow-up')?' returned':' turn '+n)
    if (first && name==='Lens') return pass('p')
    if (input.endsWith('Fallback pass')) text='[[PASS]]'
    if(input.includes('Project files: ')){
      const [file]=JSON.parse(input.split('Project files: ').at(-1))
      row('assistant',[{type:'tool_use',id:'read',name:'Read',input:{file_path:file}}])
      const contents=fs.readFileSync(file,'utf8')
      row('user',[{type:'tool_result',tool_use_id:'read',content:contents}])
      if(contents.includes('chosenEvidence = 7')) text=name==='Rivet'?'Rivet has the evidence':'Other role responded'
    }
    if(designing) {
      const mcp=JSON.parse(args[args.indexOf('--mcp-config')+1]).mcpServers
      const server=Object.entries(mcp).find(([name])=>name.startsWith('fledgent_member_'))[1]
      function send(method,params={}) {
        const input=JSON.stringify({jsonrpc:'2.0',id:n,method,params})+'\n'
        const child=require('node:child_process').spawnSync(server.command,server.args,{windowsHide:true,encoding:'utf8',input,timeout:9000})
        if(child.status!==0) throw Error(child.stderr || String(child.error))
        return JSON.parse(child.stdout).result
      }
      function tool(name,args={}) {
        const result=send('tools/call',{name,arguments:args})
        const id=name+n
        row('assistant',[{type:'tool_use',id,name,input:args}])
        row('user',[{type:'tool_result',tool_use_id:id,content:result.content[0].text}])
        return result.isError ? null : JSON.parse(result.content[0].text)
      }
      try {
        const names=send('tools/list').tools.map(t=>t.name)
        const draft=tool('read_member_draft')
        const choices=tool('member_options')
        const {reply,...changes}=JSON.parse(fs.readFileSync(db+'.answer','utf8'))
        const result=Object.keys(changes).length && tool('update_member_draft',{turn:draft.turn,changes})
        fs.appendFileSync(db+'.tools',JSON.stringify({draft,names,choices,result})+'\n')
        text=result===null?'That change is unavailable.':reply
      } catch(error) { text=String(error);fs.writeFileSync(db+'.failure',text) }
    }
    row('assistant',[{type:'text',text}])
    console.log(text)
    status('idle')
  }
  if(input.endsWith('Steer this turn')) clearTimeout(pending)
  if(input.endsWith('Pause now')) return
  // Claude can report idle between MCP calls, and can render the final
  // answer in the terminal before flushing the corresponding JSONL line.
  if(input.endsWith('Remaining tasks')) {
    // A public summary exists only on screen. Neither the private block nor
    // the adjacent colored tool status belongs in chat.
    const say='\x1b[38;2;255;255;255m● \x1b[m'
    const gray='\x1b[38;2;168;168;168m'
    row('assistant',[{type:'thinking',thinking:'private-reasoning'},{type:'tool_use',name:'Read',id:'start',input:{message:'secret-input'}}],'tool_use')
    process.stdout.write('\x1b[?1049h\x1b[38;2;168;168;168;48;2;50;50;50m❯ \x1b[38;2;255;255;255m'+input.replaceAll('\n','\r\n  ')+'\x1b[m\r\n\r\n'+
      '\x1b[38;2;255;107;128m● \x1b[mMCP task private-operation failed.\r\n\r\n'+
      say+'Reviewing the task list.\r\n  '+gray+'·\u00a0summary\x1b[m\r\n\r\n'+
      gray+'● \x1b[mCalling fledgent 3 times\r\n')
    pending=()=>{
      row('user',[{type:'tool_result',tool_use_id:'start',content:'secret-output'}])
      process.stdout.write('  Called fledgent 12 times\r\n\r\n'+say+'Checking 13 tasks.\r\n')
      row('assistant',[{type:'text',text:'Checking 13 tasks.'}],'tool_use')
      status('idle')
      pending=()=>{
        row('assistant',[{type:'tool_use',name:'Read',id:'tasks',input:{message:'secret-input'}}],'tool_use')
        row('user',[{type:'tool_result',tool_use_id:'tasks',content:'secret-output'}])
        process.stdout.write('  Called fledgent 2 times\r\n\r\n'+say+'9 tasks remain')
        pending=()=>{
          const text='9 tasks remain.\n\n'+Array.from({length:9},(_,i)=>'- Task '+(i+1)+' needs review.').join('\n')
          row('assistant',[{type:'text',text}],'end_turn')
          status('idle')
        }
      }
    }
    return
  }
  // Interactive clients can paint text before they append an assistant record.
  if(input.endsWith('Count on screen')) {
    process.stdout.write('❯ '+input+'\r\n\r\n● 1, 2, 3')
    pending=()=>{
      process.stdout.write(', 4, 5')
      pending=()=>{
        row('assistant',[{type:'text',text:'1, 2, 3, 4, 5, 6'}])
        status('idle')
      }
    }
    return
  }
  // Let the browser advance a single live turn across two tools and an approval.
  if(input.endsWith('Stream the preview')) {
    pending=()=>{
      row('assistant',[{type:'text',text:'Reading **the project**.'},
        {type:'tool_use',name:'Read',id:'probe',input:{file_path:'private-input'}}])
      row('user',[{type:'tool_result',tool_use_id:'probe',content:'private-output'}])
      pending=()=>{
        row('assistant',[{type:'text',text:'Checking the rules.'}])
        status('waiting')
        pending=end
      }
    }
    return
  }
  if(input.endsWith('Needs approval')) {status('waiting');pending=end;return}
  setTimeout(end,75)
}
process.stdin.setRawMode(true)
process.stdin.setEncoding('utf8')
process.stdin.on('data',s=>{
  if(s==='\x1b'){
    clearTimeout(pending);status('idle')
    fs.appendFileSync(db+'.interrupt-'+name,String(count)+'\n')
    return
  }
  if(['p','s','x','d','m'].includes(s)){pass(s);return}
  if(typeof testApp !== 'undefined' && (s==='!'||s==='?')){
    const args = s==='!' ? ['team'] : ['_gateway','--client','claude','--agent',process.env.FLEDGENT_SESSION_AGENT,'--member',process.env.FLEDGENT_SESSION_MEMBER]
    const run = require('node:child_process').spawnSync(testApp,args,{windowsHide:true,encoding:'utf8',input:'team\0',timeout:7000})
    fs.writeFileSync(db+'.live-'+s.replace('?','gateway'),JSON.stringify({status:run.status,data:run.stdout,error:run.stderr}))
    return
  }
  if(s==='y'&&typeof pending==='function'){const next=pending;pending=null;next();return}
  buffer+=s
  const match=/\x1b\[200~([\s\S]*?)\x1b\[201~[\r\n]/.exec(buffer)
  if(match){buffer='';accept(match[1])}
})
if(args.includes('--')) accept(args.at(-1))
else status('idle')
`

// Two instances share one OpenCode-shaped database and project directory.
// Each should see only its own native transcript.
const inputLoop = String.raw`
process.stdin.setRawMode(true)
process.stdin.on('data',s=>{
  buffer+=s
  const match=/\x1b\[200~([\s\S]*?)\x1b\[201~[\r\n]/.exec(buffer)
  if(match){buffer='';turn(match[1])}
})
`

export const databaseClient = String.raw`
const args=process.argv.slice(2)
if(args.includes('--version')) {console.log('2.6.7');process.exit(0)}
if(!process.stdin.isTTY || !args.includes('--prompt')) process.exit(1)
const db=new (require('node:sqlite').DatabaseSync)(process.env.OPENCODE_DB)
const member=process.env.FLEDGENT_SESSION_MEMBER
const config=JSON.parse(process.env.OPENCODE_CONFIG_CONTENT)
const agent=config.default_agent
const resumed=args.includes('--session')
const id=resumed?args[args.indexOf('--session')+1]:'ses_'+process.pid
const at=Date.now()
db.exec('PRAGMA busy_timeout=5000')
if(!resumed)db.prepare('INSERT INTO session_v2 VALUES(?,?,NULL,?,NULL,?,?,NULL,?,NULL,NULL)').run(id,process.cwd(),member,at,at,at)
let n=resumed?Number(db.prepare("SELECT count(*) AS n FROM session_message WHERE session_id=? AND type='user'").get(id).n):0,buffer=''
const append=db.prepare('INSERT INTO session_message VALUES(?,?,?,?,?,?,?)')
function turn(input){
  const t=Date.now(), name=id+'_'+(++n)
  db.exec('BEGIN IMMEDIATE')
  append.run(name+'q',id,'user',n*2,t,t,JSON.stringify({agent,text:input}))
  append.run(name+'a',id,'assistant',n*2+1,t+1,t+1,JSON.stringify({agent,text:member+' reply '+n}))
  db.prepare('UPDATE session_v2 SET time_updated=?,time_idle=? WHERE id=?').run(t+1,t+1,id)
  db.exec('COMMIT')
}
${inputLoop}
turn(args[args.indexOf('--prompt')+1])
`

// Codex keeps the JSONL file open while its CLI owns the thread.
export const rolloutClient = String.raw`
const args=process.argv.slice(2)
// Fledgent asks for the servers first, because a member only gets its own.
if(args.includes('mcp') && args.includes('list')) {console.log('[]');process.exit(0)}
if(!process.stdin.isTTY || !args.includes('--') || args.includes('exec')) process.exit(1)
const fs=require('node:fs'),path=require('node:path')
const home=process.env.CODEX_HOME
const db=new (require('node:sqlite').DatabaseSync)(path.join(home,'state_5.sqlite'))
const resumed=args.includes('resume')
const id=resumed?args[args.lastIndexOf('--')-1]:require('node:crypto').randomUUID()
const file=path.join(home,'sessions','rollout-'+id+'.jsonl')
const fd=fs.openSync(file,'a')
const now=Math.floor(Date.now()/1000)
if(!resumed)db.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?,?,0)').run(id,file,now,now,'cli',process.cwd(),'Chat')
let buffer='',n=resumed?fs.readFileSync(file,'utf8').split('"task_started"').length-1:0
const log=(type,payload)=>fs.writeSync(fd,JSON.stringify({timestamp:new Date().toISOString(),type,payload})+'\n')
function turn(text){
  log('event_msg',{type:'task_started'})
  log('response_item',{type:'message',role:'user',content:[{type:'input_text',text}]})
  const reply=++n===1?'Ready in '+process.pid:'Continued in '+process.pid
  log('response_item',{type:'message',role:'assistant',content:[{type:'output_text',text:reply}]})
  log('event_msg',{type:'task_complete'})
}
${inputLoop}
turn(args.at(-1))
`
