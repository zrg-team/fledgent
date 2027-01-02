// Stand-ins for the clients that take messages of other sessions in the way of each real one. Each
// writes down every turn that it begins, and how the text of it came in.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { home, until } from './home.mjs'
import { program } from './program.mjs'

/** What all of them do. A turn with "take your time" goes on until the file `go` is there. */
const common = String.raw`
const fs=require('node:fs'),path=require('node:path')
const args=process.argv.slice(2), home=process.env.HOME, terminal=process.env.FLEDGENT_TERMINAL
if(args.includes('--version')) {console.log(version);process.exit(0)}
const at=(...p)=>path.join(home,...p)
const told=(text,how)=>fs.appendFileSync(at('turns'),JSON.stringify({terminal,how,text})+'\n')
const until=(there,next)=>there()?next():setTimeout(()=>until(there,next),60)
const long=(text)=>text.includes('take your time')
/** Calls next when the turn is over. */
const work=(text,next)=>until(()=>!long(text)||fs.existsSync(at('go')),next)
let field=''
/** Keys as a client takes them: a paste in one piece, and Enter sends what is in the field. */
function listen(turn){
  process.removeAllListeners('warning')
  const draw=()=>process.stdout.write('\x1b[2J\x1b[H> '+field.replaceAll('\n','\r\n  '))
  process.stdout.write('\x1b[?2004h')
  draw()
  process.stdin.setRawMode(true)
  process.stdin.setEncoding('utf8').on('data',s=>{
    for(const [,pasted,key] of s.matchAll(/\x1b\[200~([\s\S]*?)\x1b\[201~|([\s\S])/g)){
      if(pasted!==undefined) field+=pasted
      else if(key==='\x7f') field=field.slice(0,-1)
      else if(key==='\r'){const text=field;field='';if(text)turn(text,'typed')}
      else field+=key
    }
    draw()
  })
  // The environment of its commands, for a test that does what an agent would do.
  fs.mkdirSync(at('agents'),{recursive:true})
  fs.writeFileSync(at('agents',terminal+'.json'),JSON.stringify({pid:process.pid,env:process.env,args}))
}
`
/** It has an inbox, and tells only its own hooks where it is. It can also ask the user something. */
export const withInbox =
  "const version='2.1.358 (Claude Code)'" +
  common +
  String.raw`
if(!process.stdin.isTTY||args.includes('-p')) {console.log('[]');process.exit(0)}
const {randomUUID}=require('node:crypto')
const resumed=args.includes('--resume')&&args[args.indexOf('--resume')+1]
const sessionId=resumed||randomUUID(), pid=process.pid, cwd=process.cwd(), startedAt=Date.now()
const logs=at('claude','projects',cwd.replace(/[^a-zA-Z0-9]/g,'-'))
fs.mkdirSync(logs,{recursive:true})
fs.mkdirSync(at('claude','sessions'),{recursive:true})
const status=status=>fs.writeFileSync(at('claude','sessions',pid+'.json'),JSON.stringify({
  pid,sessionId,cwd,startedAt,status,statusUpdatedAt:Date.now(),entrypoint:'cli'}))
const row=(type,content,more)=>fs.appendFileSync(path.join(logs,sessionId+'.jsonl'),JSON.stringify({
  type,sessionId,cwd,timestamp:new Date().toISOString(),message:{role:type,content},...more})+'\n')
const queue=[]
let busy=false
function turn(text,how){
  if(busy) return queue.push([text,how])
  busy=true
  told(text,how)
  status('busy')
  if(how==='inbox') row('user','Another Claude session sent a message:\n'+text+'\n\nThis came from another Claude session.',{isMeta:true})
  else row('user',text)
  const end=()=>work(text,()=>{
    row('assistant',[{type:'text',text:'Done.'}])
    status('idle')
    busy=false
    if(queue.length) turn(...queue.shift())
  })
  if(!text.includes('ask me')) return end()
  status('waiting')
  until(()=>fs.existsSync(at('answered')),end)
}
status('idle')
const settings=JSON.parse(args.includes('--settings')?args[args.indexOf('--settings')+1]:'{}')
const hooks=(settings.hooks?.SessionStart??[]).flatMap(x=>x.hooks)
if(hooks.length&&!fs.existsSync(at('no-inbox'))){
  const token=randomUUID()
  const place=process.platform==='win32'?'\\\\.\\pipe\\stand-in-'+pid:path.join(home,pid+'.sock')
  require('node:net').createServer(socket=>{
    let all='',open=false
    socket.setEncoding('utf8').on('error',()=>{}).on('data',s=>{
      const lines=(all+=s).split('\n')
      all=lines.pop()
      for(const line of lines.map(x=>JSON.parse(x))){
        if(line.type==='auth') open=line.token===token
        else if(open) turn(line.message.content,'inbox')
      }
    }).on('end',()=>socket.end())
  }).listen(place,()=>{
    const env={...process.env,CLAUDE_CODE_MESSAGING_SOCKET:place,CLAUDE_CODE_MESSAGING_TOKEN:token}
    for(const x of hooks) require('node:child_process').spawn(x.command,x.args,{env,stdio:'ignore',windowsHide:true})
  })
}
listen(turn)
if(args.includes('--')) turn(args.at(-1),'start')
`
/** It keeps messages for its sessions, and another run of it puts them there. */
export const withQueue =
  "const version='codex-cli 0.180.0'" +
  common +
  String.raw`
if(args.includes('mcp')&&args.includes('list')) {console.log('[]');process.exit(0)}
const option=name=>args[args.indexOf(name)+1]
if(args.includes('queue')){
  if(fs.existsSync(at('no-queue'))) {console.error("error: unrecognized subcommand 'queue'");process.exit(2)}
  fs.appendFileSync(at('queue-'+option('--thread')),JSON.stringify(option('--message'))+'\n')
  process.exit(0)
}
if(!process.stdin.isTTY) process.exit(1)
const dir=at('codex')
const db=new (require('node:sqlite').DatabaseSync)(path.join(dir,'state_5.sqlite'))
db.exec('PRAGMA busy_timeout=5000')
const old=args.includes('resume')&&args.at(-1)
const id=old||require('node:crypto').randomUUID()
const file=path.join(dir,'sessions','rollout-'+id+'.jsonl')
const queued=()=>fs.existsSync(at('queue-'+id))?fs.readFileSync(at('queue-'+id),'utf8').trim().split('\n'):[]
let fd=old&&fs.openSync(file,'a'),busy=false,read=queued().length
const log=(type,payload)=>fs.writeSync(fd,JSON.stringify({timestamp:new Date().toISOString(),type,payload})+'\n')
function turn(text,how){
  busy=true
  // Like the real one, it has no thread before the first request.
  if(!fd){
    fs.mkdirSync(path.dirname(file),{recursive:true})
    fd=fs.openSync(file,'a')
    log('session_meta',{id,cwd:process.cwd(),source:'cli'})
    const now=Math.floor(Date.now()/1000)
    db.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?,?,0)').run(id,file,now,now,'cli',process.cwd(),'')
  }
  told(text,how)
  log('event_msg',{type:'task_started'})
  log('response_item',{type:'message',role:'user',content:[{type:'input_text',text}]})
  work(text,()=>{
    log('response_item',{type:'message',role:'assistant',content:[{type:'output_text',text:'Done.'}]})
    log('event_msg',{type:'task_complete'})
    busy=false
  })
}
setInterval(()=>{
  const all=queued()
  if(!busy&&all.length>read) turn(JSON.parse(all[read++]),'queue')
},100)
listen(turn)
if(args.includes('--')) turn(args.at(-1),'start')
`
/** It has no way in but the keyboard, like any client that Fledgent does not know better. */
export const withKeys =
  "const version='2.6.7'" +
  common +
  String.raw`
if(!process.stdin.isTTY) process.exit(1)
const db=new (require('node:sqlite').DatabaseSync)(process.env.OPENCODE_DB)
db.exec('PRAGMA busy_timeout=5000')
const old=args.includes('--session')&&args[args.indexOf('--session')+1]
const id=old||'ses_'+process.pid
let n=old?db.prepare('SELECT count(*) c FROM session_message WHERE session_id=?').get(id).c:0
function turn(text,how){
  const t=Date.now(), name=id+'_'+(++n)
  const add=(type,at,text)=>db.prepare('INSERT INTO session_message VALUES(?,?,?,?,?,?,?)')
    .run(name+type,id,type,n*2+(type==='user'?0:1),at,at,JSON.stringify({text}))
  if(n===1) db.prepare('INSERT INTO session_v2 VALUES(?,?,NULL,?,NULL,?,?,NULL,?,NULL,NULL)').run(id,process.cwd(),'',t,t,t)
  told(text,how)
  add('user',t,text)
  db.prepare('UPDATE session_v2 SET time_updated=?,time_busy=? WHERE id=?').run(t,t+1,id)
  work(text,()=>{
    const t=Date.now()+2
    add('assistant',t,'Done.')
    db.prepare('UPDATE session_v2 SET time_updated=?,time_idle=? WHERE id=?').run(t,t,id)
  })
}
listen(turn)
if(args.includes('--prompt')) turn(args[args.indexOf('--prompt')+1],'start')
`
/** Their processes are known by these names. */
export const files = { codex: 'bin/codex.js', opencode: 'bin/opencode.js' }
/** The databases of the clients that keep their sessions in one. */
export const tables = {
  'codex/state_5.sqlite':
    'CREATE TABLE threads(id TEXT,rollout_path TEXT,created_at INT,updated_at INT,source TEXT,cwd TEXT,title TEXT,archived INT)',
  'opencode.db':
    'CREATE TABLE session_v2(id TEXT,directory TEXT,parent_id TEXT,title TEXT,model TEXT,time_created INT,time_updated INT,time_archived INT,time_busy INT,time_idle INT,time_suspended INT);' +
    'CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INT,time_created INT,time_updated INT,data TEXT);' +
    'CREATE TABLE session_part(message_id TEXT,session_id TEXT,ordinal INT,time_created INT,time_updated INT,data TEXT);',
}

export const clients = { claude: withInbox, codex: withQueue, opencode: withKeys }
/** How each of them writes down a command that its agent runs. The stand-ins run none by themselves. */
const ran = {
  claude(file, key, command, at) {
    const dir = file('claude/projects')
    const log = fs.readdirSync(dir).map((name) => path.join(dir, name, key + '.jsonl'))
    const content = [{ type: 'tool_use', id: 'run-' + at, name: 'Bash', input: { command } }]
    const row = { type: 'assistant', timestamp: new Date(at).toISOString(), message: { content } }
    fs.appendFileSync(log.find(fs.existsSync), JSON.stringify(row) + '\n')
  },
  codex(file, key, command, at) {
    const input = `const r = await tools.exec_command({cmd:${JSON.stringify(command)}});\ntext(r.output)`
    const payload = { type: 'custom_tool_call', name: 'exec', call_id: 'run-' + at, input }
    const row = { timestamp: new Date(at).toISOString(), type: 'response_item', payload }
    fs.appendFileSync(file(`codex/sessions/rollout-${key}.jsonl`), JSON.stringify(row) + '\n')
  },
  opencode(file, key, command, at) {
    const db = new DatabaseSync(file('opencode.db'))
    db.exec('PRAGMA busy_timeout=5000')
    const state = { status: 'completed', input: { command }, output: 'Delivered' }
    const data = JSON.stringify({ content: [{ type: 'tool', tool: 'bash', state }] })
    db.prepare('INSERT INTO session_message VALUES(?,?,?,?,?,?,?)').run(
      ...['run-' + at, key, 'assistant', at, at, at, data],
    )
    db.close()
  },
}
/** A project with the real app around these clients. The user has turned messages on, or not. */
export async function project(t, on = true) {
  const w = await home(t, clients, files)
  for (const [file, sql] of Object.entries(tables)) {
    const db = new DatabaseSync(path.join(w.base, file))
    db.exec('PRAGMA journal_mode=WAL;' + sql)
    db.close()
  }
  const id = w.init('shop')
  w.start()
  /** Changes a project as the user does it in the app. */
  const set = async (op, more, project = id) => {
    const { version } = (await w.ask({ op: 'list' })).agents.find((x) => x.id === project)
    await w.ask({ op, id: project, version, ...more })
  }
  for (const client of Object.keys(clients)) await set('install', { client })
  if (on) await set('messages', { enabled: true })
  const file = (name) => path.join(w.base, name)
  const agent = (id) => JSON.parse(fs.readFileSync(file(`agents/${id}.json`), 'utf8'))
  /** Runs a command as the agent in this session would do it. */
  const does = (session, ...args) =>
    new Promise((done) => {
      const env = session ? agent(session).env : w.env
      const x = spawn(program, args, { cwd: w.dir('shop'), env, windowsHide: true })
      let [out, err] = ['', '']
      x.stdout.setEncoding('utf8').on('data', (s) => (out += s))
      x.stderr.setEncoding('utf8').on('data', (s) => (err += s))
      x.on('close', (code) => done({ code, out: out.trim(), err: err.trim() }))
    })
  const turns = (terminal) =>
    fs.existsSync(file('turns'))
      ? fs
          .readFileSync(file('turns'), 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line))
          .filter((x) => x.terminal === terminal)
      : []
  return {
    ...w,
    id,
    set,
    agent,
    does,
    turns,
    send: (from, to, text) => does(from, 'send', to.slice(0, 8), text),
    /** The same, and the client of the sender has the command in its log, like a real one. */
    async sendAsAgent(from, to, text, command = `freehand send ${to.slice(0, 8)} '${text}'`) {
      const look = async () => (await w.ask({ op: 'terminalList' })).find((x) => x.id === from)
      const { client, resume } = await until(async () => {
        const x = await look()
        return x?.resume && x
      }, 'the session to have an ID')
      ran[client](file, resume, command, Date.now())
      return does(from, 'send', to.slice(0, 8), text)
    },
    /** Opens a session and waits until it is free. */
    async open(client, task, member) {
      const terminal = await w.ask({ op: 'terminalStart', agent: id, client, task, member })
      await until(() => fs.existsSync(file(`agents/${terminal}.json`)), client + ' to open')
      const free = async () =>
        new RegExp(`^${terminal.slice(0, 4)}.* is free`, 'm').test((await does(null, 'sessions')).out)
      if (on && task && !/take your time|ask me/.test(task)) await until(free, client + ' to be free')
      return terminal
    },
    /** The messages that have come into a session. */
    got: (terminal) => turns(terminal).filter((x) => x.text.startsWith('[Message from another session')),
    async list() {
      return (await w.ask({ op: 'messageList' })).messages
    },
    async message(text, state) {
      const look = async () =>
        (await w.ask({ op: 'messageList' })).messages.find((m) => m.text === text && m.state === state)
      return until(look, `"${text}" to be ${state}`).catch(async (e) => {
        const all = (await w.ask({ op: 'messageList' })).messages
        throw Error(e.message + '\n' + all.map((m) => JSON.stringify(m)).join('\n'))
      })
    },
  }
}
