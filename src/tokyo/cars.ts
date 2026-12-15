export const cars = {
  supra:{ hull:[0.933,2.28], axle:[0.745,1.259], make:'Toyota', model:'Supra', series:'A80', year:1994, paint:0xe3e3dc, price:2400, speed:283, power:8.6, grip:.93, drift:1.04, rpm:7350, cylinders:6, rear:[.81,2.202], exhaust:[-.46,.25,2.24] },
  r34:{ hull:[0.96,2.34], axle:[0.745,1.3414], make:'Nissan', model:'Skyline GT-R', series:'R34', year:2000, paint:0x2b5bad, price:0, speed:296, power:9.5, grip:1.1, drift:.91, rpm:8150, cylinders:6, rear:[.89,2.266], exhaust:[.415,.28,2.23] },
  bmw:{ hull:[0.906,2.23], axle:[0.727,1.252], make:'BMW',model:'M3', series:'E36', year:1995, paint:0x693747, price:4400, speed:264, power:8, grip:.98, drift:1.18, rpm:7550, cylinders:6, rear:[.79,2.11], exhaust:[.48,.22,2.24] },
  mustang:{ hull:[1.041,2.42], axle:[0.792,1.293], make:'Ford',model:'Mustang',series:'ROUSH',year:2019,paint:0x404b54,price:7200,speed:302,power:10.1,grip:.89,drift:1.13,rpm:7200,cylinders:8,rear:[.8,2.39],exhaust:[.66,.26,2.39] },
  lada:{ hull:[0.886,2.09], axle:[0.714,0.956], make:'LADA',model:'2107',series:'1.6 Turbo',year:2005,paint:0x789085,price:0,speed:215,power:7.3,grip:.9,drift:1.26,rpm:6500,cylinders:4,rear:[.74,2.034],exhaust:[.52,.17,2.075] },
  italia:{ hull:[1.11,2.27], axle:[0.83,1.496], make:'Ferrari',model:'458 Italia',series:'V8',year:2011,paint:0xb91f17,price:12000,speed:325,power:10.6,grip:1.07,drift:.97,rpm:9000,cylinders:8,rear:[.89,2.076],exhaust:[0,.415,2.27] },
} as const
export type CarId=keyof typeof cars
export const fleet = Object.keys(cars) as CarId[]
export const civilians = ['sedan','pickup','van','coupe','wagon','mini','hatch','suv'] as const
export type Vehicle=CarId | typeof civilians[number]
export const finishes=[0xe3e3dc,0x404b54,0x19191c,0x2b5bad,0x789085,0x1c4540,0x693747,0xb91f17,0xe86b22,0xedb12e]
export const wheels=[0x9d9fa0,0x535457,0xb4814d,0xdfdede]
export interface Livery { paint:number;rim:number; satin:boolean; spokes:boolean }
export function stock(id:CarId):Livery {
  return { paint:cars[id].paint,rim:id==='mustang'?1:0,satin:false,spokes:false }
}
