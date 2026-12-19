"""Fetch CC0 environment sources from Poly Haven with file integrity verification."""
from pathlib import Path
from hashlib import file_digest
import json
import time
from concurrent.futures import ThreadPoolExecutor
import requests

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'output/reboot/temp/nature'
OUT.mkdir(exist_ok=True,parents=True)
headers={'User-Agent':'PassGame/1.0 (local Blender scene preparation)'}
models=['fir_tree_01','pine_tree_01','tree_small_02','fir_sapling_medium','shrub_01','shrub_04',
        'grass_medium_01','grass_medium_02','rock_moss_set_01','rock_face_01','fern_02']
textures=['asphalt_02','asphalt_04','worn_asphalt','gravel_ground_01','forest_ground_04','forest_leaves_03',
          'concrete_wall_003','lichen_rock','rock_face_02']
skies=['kloppenheim_06_puresky','belfast_sunset_puresky','autumn_road','industrial_sunset_02_puresky','evening_road_01_puresky',
       'qwantani_sunset_puresky','rosendal_park_sunset_puresky']

def verified(path,meta):
    if not path.is_file() or path.stat().st_size!=meta['size']:return False
    with path.open('rb') as f:return file_digest(f,'md5').hexdigest()==meta['md5']

def fetch(pair):
    path,meta=pair
    if verified(path,meta):return
    path.parent.mkdir(exist_ok=True,parents=True)
    tmp=path.with_suffix(path.suffix+'.tmp')
    for retry in range(4):
        try:
            r=requests.get(meta['url'],headers=headers,timeout=(12,60),stream=True)
            r.raise_for_status()
            with tmp.open('wb') as f:
                for chunk in r.iter_content(262144): f.write(chunk)
            if not verified(tmp,meta):raise ValueError('size or checksum mismatch')
            tmp.replace(path)
            print('verified',path.name,meta['size'],flush=True)
            return
        except Exception as e:
            print('failed',path.name,e,flush=True)
            time.sleep(1+retry)
    raise RuntimeError(path)

def manifest(key):
    source=OUT/(key+'.json')
    if not source.exists():
        r=requests.get('https://api.polyhaven.com/files/'+key,headers=headers,timeout=(12,28))
        r.raise_for_status()
        source.write_bytes(r.content)
    data=json.loads(source.read_bytes())
    if key in models:
        main=data['gltf']['1k']['gltf']
        items=[(OUT/key/(key+'.gltf'),main)]
        for path,item in main['include'].items():
            target=OUT/key/path
            assert target.resolve().is_relative_to(OUT/key)
            items.append((target,item))
        if key in ('fern_02','grass_medium_01','grass_medium_02','shrub_04','shrub_01'):
            for path,item in data['blend']['1k']['blend']['include'].items():
                if path.endswith('_alpha_1k.png') or '_dry_diff_' in path:
                    items.append((OUT/key/'textures'/Path(path).name,item))
    elif key in skies:
        main=data['hdri']['8k' if key=='kloppenheim_06_puresky' else '4k']['hdr']
        items=[(OUT/(key+'.hdr'),main)]
    else:
        items=[(OUT/(key+'_'+kind+'.jpg'),data[kind]['2k']['jpg'])
               for kind in ['Diffuse','nor_gl','Rough','AO'] if kind in data and 'jpg' in data[kind]['2k']]
    print(key,'%.1f MB'%(sum(n['size'] for _,n in items)/1e6),flush=True)
    return items

if __name__=='__main__':
    with ThreadPoolExecutor(4) as workers:
        jobs=[workers.submit(manifest,key) for key in skies+textures+models]
        tasks=[]
        for job in jobs:
            try: tasks.extend(job.result())
            except Exception as e: print('skipped manifest',e,flush=True)
        print('total',len(tasks),sum(n['size'] for _,n in tasks),flush=True)
        results=[workers.submit(fetch,item) for item in tasks]
        for job in results:job.result()
        print('verified all',len(tasks))
