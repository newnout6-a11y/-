"""Source the CC0 regional construction materials. Reuse checked downloads."""
from nature import OUT,headers,fetch
from concurrent.futures import ThreadPoolExecutor,as_completed
import json
import requests
import time
import sys

tiles=['japanese_stone_wall','japanese_cedar_planks','hinoki_planks','grey_roof_tiles_02',
       'white_plaster_02','concrete_panels','precast_concrete_wall','mossy_stone_wall',
       'hangar_concrete_floor','painted_metal_shutter','box_profile_metal_sheet','rusty_painted_metal',
       'wood_floor_deck','stone_block_wall','wood_textured_concrete','concrete_wall_005']
def manifest(key):
    source=OUT/(key+'.json')
    if not source.exists():
        for attempt in range(3):
            try:
                r=requests.get('https://api.polyhaven.com/files/'+key,headers=headers,timeout=(11,30))
                r.raise_for_status()
                source.write_bytes(r.content)
                break
            except requests.RequestException:
                if attempt==2:raise
                time.sleep(2+attempt)
    data=json.loads(source.read_bytes())
    items=[]
    for layer in ('Diffuse','AO','nor_gl'):
        if layer not in data:continue
        lod=data[layer].get('1k',data[layer].get('2k',{}))
        key2='jpg' if 'jpg' in lod else 'png'
        if key2 in lod:items.append((OUT/(key+'_'+layer+'.'+key2),lod[key2]))
    if not any('Diffuse' in p.name for p,_ in items):raise RuntimeError(key)
    return items

if __name__=='__main__':
    with ThreadPoolExecutor(4) as pool:
        work=[]
        for future in as_completed([pool.submit(manifest,k) for k in (sys.argv[1:] or tiles)]):
            try:work.extend(future.result())
            except Exception as err:print('Missing',err)
        wanted=sum(data['size'] for p,data in work)
        jobs={pool.submit(fetch,pair):pair for pair in work}
        print('Files',len(work),'bytes',wanted,flush=True)
        done=0
        t=time.monotonic()
        for job in as_completed(jobs):
            job.result()
            done+=jobs[job][1]['size']
            dt=max(.01,time.monotonic()-t)
            print('verified %.1f%% · %.1f MB/s · ETA %.0fs'%(100*done/wanted,done/1e6/dt,(wanted-done)*dt/done),flush=True)
