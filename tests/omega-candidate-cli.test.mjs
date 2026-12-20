import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {sampleRepository} from '../replay/checkout-sample.mjs'
import {checkoutFixtures} from '../replay/checkout-demo.mjs'

test('Omega resumes candidate behaviour twice, blocks missing analysis and rejects changed fixtures',
  {skip:process.env.NIGHTWATCH_OMEGA_TEST!=='1'},t=>{
    const root=resolve(import.meta.dirname,'..')
    const id='test-'+randomUUID()
    const campaign=join(root,'.nightwatch','campaign-'+id)
    mkdirSync(campaign)
    t.after(()=>rmSync(campaign,{recursive:true,force:true}))
    const {dir,base,head,candidate}=sampleRepository()
    t.after(()=>rmSync(dir,{recursive:true,force:true}))
    const fixtures=checkoutFixtures(base,head)
    const file=join(dir,'fixtures.json')
    writeFileSync(file,JSON.stringify(fixtures))

    function run(...flags){
      const args=['src/omega.mjs',id,'--candidate',dir,candidate,file,...flags]
      const result=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',windowsHide:true,
        env:{...process.env,SONAR_TOKEN:undefined}})
      assert.ifError(result.error)
      return result
    }
    const interrupted=run('--interrupt')
    assert.equal(interrupted.status,73,interrupted.stderr)
    function resume(){
      const result=run()
      assert.equal(result.status,2,result.stderr)
      const report=JSON.parse(result.stdout)
      assert.equal(report.mode,'candidate')
      assert.equal(report.status,'blocked')
      assert.equal(report.publish,false)
      assert.ok(!Object.hasOwn(report,'simulatedDraft'))
      assert.equal(report.checkout.behaviour,'passed')
      assert.equal(report.checkout.candidate.revision,candidate)
      assert.equal(report.checkout.quality.status,'blocked')
      assert.equal(report.checkout.quality.reason,'missing candidate analysis')
      assert.ok(report.jobs.length>0)
      return report.jobs.map(job=>{
        assert.equal(job.reused,true)
        assert.ok(job.session)
        return job.session
      })
    }
    const sessions=resume()
    assert.deepEqual(resume(),sessions)

    // A different shipping city still qualifies, but belongs to a new campaign.
    fixtures.samples[0].after.body.order.customer.shipping.city='Delhi'
    writeFileSync(file,JSON.stringify(fixtures))
    const changed=run()
    assert.equal(changed.status,1,changed.stderr)
    assert.match(changed.stderr,/inputs changed/i)
  })
