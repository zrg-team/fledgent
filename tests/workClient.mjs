// A local interactive client for the chat beside a work. The first line of a message says what it does,
// and it keeps its session where Claude Code does. No real client is asked.
export const workClient = String.raw`
const fs=require('node:fs'),path=require('node:path')
const args=process.argv.slice(2)
if(!process.stdin.isTTY || args.includes('-p')) {console.log('[]');process.exit(0)}
const home=process.env.CLAUDE_CONFIG_DIR, notes=process.env.OPENCODE_DB
const resume=args.includes('--resume') && args[args.indexOf('--resume')+1]
const sessionId=resume || require('node:crypto').randomUUID()
const startedAt=Date.now(),pid=process.pid,cwd=process.cwd()
const folder=path.join(home,'projects',cwd.replace(/[^a-zA-Z0-9]/g,'-'))
fs.mkdirSync(folder,{recursive:true})
fs.mkdirSync(path.join(home,'sessions'),{recursive:true})
const file=path.join(folder,sessionId+'.jsonl')
const status=status=>fs.writeFileSync(path.join(home,'sessions',pid+'.json'),JSON.stringify({
  pid,sessionId,cwd,startedAt,status,statusUpdatedAt:Date.now(),entrypoint:'cli'}))
const row=(type,content)=>fs.appendFileSync(file,JSON.stringify({type,sessionId,cwd,uuid:require('node:crypto').randomUUID(),
  timestamp:new Date().toISOString(),message:{role:type,content}})+'\n')
let count=0,buffer='',pending
function accept(input){
  count++
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^FLEDGENT_(SESSION|TEAM)/.test(k)))
  fs.appendFileSync(notes+'.turns',JSON.stringify({pid,cwd,input,sessionId,resume,env,args})+'\n')
  status('busy')
  row('user',input)
  const todo=input.split('\n')[0]
  const [,next,from]=/save the result as (.+?) and leave (.+?) as it is\.$/.exec(input) || []
  function write(name,text){
    const to=path.join(cwd,name)
    fs.writeFileSync(to,text)
    row('assistant',[{type:'tool_use',id:'w'+count,name:'Write',input:{file_path:to,content:text}}])
    row('user',[{type:'tool_result',tool_use_id:'w'+count,content:'File created successfully'}])
  }
  function end(){
    if(/^Hold/.test(todo) && !fs.existsSync(notes+'.go')) return void(pending=setTimeout(end,50))
    let text='Nothing was changed.'
    if(/change/i.test(todo)) {
      const drawn='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#2a6f5b"/></svg>'
      write(next,next.endsWith('.svg')?drawn:'made by '+pid+' '+count)
      text='Saved as '+next
    }
    if(/overwrite/i.test(todo)) {write(from,'written over');text='Changed it where it is'}
    if(/elsewhere/i.test(todo)) {write('posters/other-idea.svg','<svg/>');text='Made another one'}
    row('assistant',[{type:'text',text}])
    console.log(text)
    status('idle')
  }
  if(/^Break/.test(todo)) return process.exit(1)
  if(/^Needs approval/.test(todo)) {status('waiting');pending=end;return}
  setTimeout(end,75)
}
process.stdin.setRawMode(true)
process.stdin.setEncoding('utf8')
process.stdin.on('data',s=>{
  if(s==='\x1b'){clearTimeout(pending);status('idle');fs.appendFileSync(notes+'.escape','1\n');return}
  if(s==='y'&&typeof pending==='function'){const next=pending;pending=null;next();return}
  buffer+=s
  const match=/\x1b\[200~([\s\S]*?)\x1b\[201~[\r\n]/.exec(buffer)
  if(match){buffer='';accept(match[1])}
})
if(args.includes('--')) accept(args.at(-1))
else status('idle')
`
