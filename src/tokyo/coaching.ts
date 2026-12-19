import type {Drive} from './drive'

/** Prompt one action at a time before the first right-hand bend. The
 * decision points follow the same stations used by the steering tests. */
export function firstBend(d:Drive,touch:boolean,ru:boolean){
  if(d.course.id!=='pass'||d.waiting||d.atRail||d.distance<0||d.distance>175||
     d.odometer>210||d.motion.forward<3||Math.cos(d.yaw)<=0)return ''
  const t=(r:string,e:string)=>ru?r:e
  if(d.distance<22)return ''
  if(d.distance<64&&d.drift<2){
    if(d.speed<14)return t('Набери 60 км/ч для заноса','Reach 60 km/h to drift')
    return t('Впереди правый поворот. Держи газ','Right bend ahead. Stay on the gas')
  }
  if(d.pose.brake>.56&&d.driftRun>0)return t('Отпусти ручник','Release the handbrake')
  if(d.distance<95&&d.drift<2)
    return touch?t('Вправо и коротко нажми ручник','Steer right and tap the handbrake'):
      t('Держи D и коротко нажми пробел','Hold D and tap Space')
  if(d.sliding&&d.distance>=98&&d.distance<132){
    if(d.motion.assisted)return touch?t('Отпусти руль, оставь газ','Release steering, keep the gas on'):
      t('Отпусти D, держи W','Release D, keep holding W')
    return d.slip>0?t('Лови машину рулём влево','Countersteer left'):t('Лови машину рулём вправо','Countersteer right')
  }
  if(d.distance>143)return t('Дальше налево','Next bend left')
  return ''
}
