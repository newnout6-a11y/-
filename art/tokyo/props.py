"""Fetch checked CC0 props and bake their diffuse, occlusion and patina."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
import time
from nature import OUT,models,manifest,fetch,verified
PROPS=['old_tyre','tool_cart','metal_tool_chest','hanging_industrial_lamp','metal_toolbox','bench_vice_01',
       'korean_fire_extinguisher_01','portable_welding_cart','metal_jerrycan','metal_stool_02',
       'industrial_storage_cart','wooden_picnic_table','outdoor_table_chair_set_01','planter_box_01',
       'painted_wooden_bench','wooden_lantern_01','worn_metal_rack','round_wooden_table_02',
       'barrel_03','mounted_fluorescent_lights','periwinkle_plant','binoculars','wooden_crate_02',
       'folding_wooden_stool','flood_lights','planter_box_02','industrial_wall_lamp','small_oil_can_01',
       'wooden_ladder','wooden_bucket_01','adjustable_wrench','potted_plant_01']

def sources():
    models.extend(PROPS)
    with ThreadPoolExecutor(4) as pool:
        futures={pool.submit(manifest,name):name for name in PROPS}
        pairs=[]
        for future in as_completed(futures):
            try:pairs.extend(future.result())
            except Exception as e:print(futures[future],e)
        checked=sum(m['size'] for p,m in pairs if verified(p,m))
        total=sum(m['size'] for p,m in pairs)
        print('Total',len(pairs),'files',total,'bytes, verified',checked,flush=True)
        todo=[(p,m) for p,m in pairs if not verified(p,m)]
        jobs={pool.submit(fetch,pair):pair for pair in todo}
        start=time.monotonic()
        count=0
        for task in as_completed(jobs):
            task.result()
            count+=jobs[task][1]['size']
            elapsed=max(.01,time.monotonic()-start)
            print('%.1f%%  %.2f MB/s  remaining %.1fs'%(100*(count+checked)/total,count/1e6/elapsed,
                (total-count-checked)*elapsed/count),flush=True)
        if not all(verified(p,m) for p,m in pairs):raise RuntimeError('Incomplete')
        print('Ready',len(pairs))

if __name__=='__main__':
    sources()
