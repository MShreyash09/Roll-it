import {writeFileSync,existsSync,appendFileSync,readFileSync} from 'node:fs'
// Local stand-in for a remote PR lookup. One publisher, no network.
if(!existsSync('verified')){
 appendFileSync('events','verify\n')
 writeFileSync('verified','sha1')
}
if(!existsSync('remote')){
 appendFileSync('events','publish\n')
 writeFileSync('remote','PR-42',{flag:'wx'})
}
if(process.argv[2]==='interrupt') process.exit(73)
writeFileSync('checkpoint',readFileSync('remote'))
