import {clamp} from '../course'

const {abs,atan2,hypot,max,sign,sqrt}=Math

// Speeds are m/s at the tread (omega * radius). Torque divided by radius
// and rotational inertia divided by radius squared then have units N and kg.
export class Wheel {
  speed=0
  distance=0
  load=0
  fx=0
  fy=0
  slipRatio=0
  slipAngle=0
  steer=0
  heat=0
  gravel=0
  reset(speed:number){
    this.speed=speed
    this.distance=this.load=this.fx=this.fy=this.slipAngle=this.slipRatio=this.steer=this.heat=this.gravel=0
  }
}

// Normalized combined-slip curve. Smooth peak at one, then dynamic friction.
// The two components share ONE budget, including a locked wheel going sideways.
function gain(r2:number,sliding:number){
  if(r2<=1)return 2/(1+r2)
  const r=sqrt(r2)
  return (sliding+(1-sliding)/(1+1.7*(r-1)**2))/r
}

/** Integrate the shaft and patch together. Explicit wheel torque at 120 Hz
 * oscillates between spin and lock below walking speed. Solve backwards for
 * the tread speed after the contact impulse, with a static brake at zero. */
export function patch(w:Wheel,h:number,vx:number,vy:number,drive:number,brake:number,
                      inertia:number,mu:number,peakAngle:number,sliding:number){
  const ref=max(1.6,abs(vx))
  // The driven tread reaches peak traction at less slip than a tyre
  // under braking. Keep the braking peak in step with the ABS threshold.
  const alpha=atan2(vy,ref)
  const y=alpha/peakAngle
  const traction=drive*vx>0&&!brake?max(0,1-abs(y)):0
  const slipScale=(.116-.036*traction)*ref
  const yy=y*y
  const limit=w.load*mu
  const response=h/inertia
  const maxChange=response*limit
  let free=w.speed+drive*response
  let locked=false
  if(brake>0){
    const x=-vx/slipScale
    const stop=free-maxChange*x*gain(x*x+yy,sliding)
    locked=abs(stop)<=brake*response
    free-=sign(stop)*brake*response
  }
  const difference=free-vx
  let x:number
  if(locked)x=-vx/slipScale
  else{
    // Bounded scalar root for |v_free - vx| = a * slip + h*Fx/m.
    const d=abs(difference)
    let lo=max(0,(d-maxChange)/slipScale),hi=d/slipScale
    for(let i=0;i<11;i++){
      const mid=(lo+hi)*.5
      if(mid*(slipScale+maxChange*gain(mid*mid+yy,sliding))>d)hi=mid
      else lo=mid
    }
    const l=lo*(slipScale+maxChange*gain(lo*lo+yy,sliding))
    const r=hi*(slipScale+maxChange*gain(hi*hi+yy,sliding))
    x=sign(difference)*(lo+(hi-lo)*clamp((d-l)/max(1e-12,r-l),0,1))
  }
  const k=limit*gain(x*x+yy,sliding)
  w.fx=x*k
  w.fy=-y*k
  w.speed=locked?0:free-response*w.fx
  w.slipRatio=(w.speed-vx)/ref
  w.slipAngle=alpha
  w.distance+=w.speed*h
  // Rolling deformation below the peak should not sound or smoke like
  // a burnout. Fade out an unloaded inner wheel below 1.4 kN as well.
  const loss=((w.speed-vx)*w.fx-vy*w.fy)/max(w.load,1400)
  w.heat=clamp((loss-1.05)/8,0,1)*clamp((x*x+yy-.75)/1.25,0,1)
}

/** Transfer a limited amount of the available torque from the faster half
 * shaft to the slower one. Equal and opposite, so this never adds drive. */
export function differential(left:Wheel,right:Wheel,drive:number,lock:number){
  const limit=abs(drive)*lock+260
  return clamp((left.speed-right.speed)*440,-limit,limit)
}

export function rollingSlip(wheels:Wheel[]){
  return hypot(wheels[2].slipRatio,wheels[3].slipRatio)*Math.SQRT1_2
}
