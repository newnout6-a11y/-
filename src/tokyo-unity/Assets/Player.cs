using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace Touge
{
    /// <summary>
    /// Unity owns the visible canvas. The browser passes simulation samples to
    /// Update, then a camera command buffer draws the two sun maps, local
    /// reflection probe, main scene, transparent layers and film response.
    /// </summary>
    public sealed partial class Runtime
    {
        static readonly string[] maps={"uSky","uBlocks","uSigns","uAsphalt","uWear","uAggregate","uGround","uRelief","uCanopy","uPanel","uGrove","uTopo","uWild","uBuilding","uProps"};
        static readonly string[] vectors={"uHero","uLamps","uSun","uAmbient","uDirect","uHaze","solar"};
        static readonly string[] roadFields={"uLane","uWidth","uCount","uFinish"};
        readonly Material[] passes=new Material[12];
        readonly Plane[] planes=new Plane[6];
        readonly MaterialPropertyBlock props=new MaterialPropertyBlock();
        readonly CommandBuffer cmd=new CommandBuffer {name="TOUGE film"};
        RenderTexture frameTarget,terrainShadow,carShadow,probe,probeNext,highlights,lake;
        Vector3 probeCentre;
        int nextFace=6;
        Matrix4x4 lakeVp;
        float mirrorTime=-10;
        const float LakeLevel=-81.85f;
        const float HarbourLevel=-41f;
        Vector3 shadowOrigin;
        Matrix4x4 terrainMatrix;
        float probeTime=-10,probeSwap=-10,previousQuality=-1;
        bool readyToPresent,hasImage,reported;
        Mesh quad;
        Camera lens;
        static readonly Vector3[] directions={Vector3.right,Vector3.left,Vector3.up,Vector3.down,Vector3.forward,Vector3.back};

        void Awake(){
            lens=GetComponent<Camera>();
            ConfigurePlayer(lens);
            for(int i=0;i<passes.Length;i++){
                var shader=Resources.Load<Shader>("Pass"+i);
                if(shader==null||!shader.isSupported)throw new InvalidOperationException($"Unsupported TOUGE shader pass {i}");
                passes[i]=new Material(shader);
            }
            quad=new Mesh{
                name="Film gate",
                vertices=new[]{new Vector3(-1,-1,0),new Vector3(1,-1,0),new Vector3(1,1,0),new Vector3(-1,1,0)},
                uv=new[]{Vector2.zero,Vector2.right,Vector2.one,Vector2.up},
                triangles=new[]{0,1,2,0,2,3}
            };
            lens.AddCommandBuffer(CameraEvent.AfterEverything,cmd);
        }

        static void Drop(RenderTexture rt){
            if(rt==null)return;
            rt.Release();
            Destroy(rt);
        }
        static RenderTexture Buffer(string title,int w,int h,int samples=1,bool cube=false){
            var rt=new RenderTexture(w,h,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear){
                name=title, wrapMode=TextureWrapMode.Clamp,filterMode=cube?FilterMode.Trilinear:FilterMode.Bilinear,
                dimension=cube?TextureDimension.Cube:TextureDimension.Tex2D,
                antiAliasing=samples,useMipMap=cube,autoGenerateMips=false
            };
            if(!rt.Create())throw new InvalidOperationException("Cannot allocate "+title);
            return rt;
        }
        bool Allocate(){
            int w=(int)frame[8],h=(int)frame[9];
            float q=frame[3];
            if(frameTarget!=null&&frameTarget.width==w&&frameTarget.height==h&&q==previousQuality)return false;
            Drop(frameTarget);Drop(highlights);Drop(lake);
            lake=null;
            bool low=q<.75f,ultra=q>1f;
            frameTarget=Buffer("Colour",w,h,low?1:4);
            highlights=Buffer("Highlight field",Mathf.Max(1,w/4),Mathf.Max(1,h/4));
            if(q!=previousQuality){
                previousQuality=q;
                Drop(terrainShadow);Drop(carShadow);Drop(probe);Drop(probeNext);
                int far=low?1024:ultra?3072:2048,near=low?384:ultra?1024:768,size=low?128:256;
                terrainShadow=Buffer("Trees and structures",far,far);
                carShadow=Buffer("Rolling contact",near,near);
                probe=Buffer("Lacquer",size,size,1,true);
                probeNext=Buffer("Next lacquer",size,size,1,true);
                terrainShadow.filterMode=FilterMode.Point;
                carShadow.filterMode=FilterMode.Point;
            }
            return true;
        }
        void Configure(){
            for(int j=0;j<maps.Length;j++)cmd.SetGlobalTexture(maps[j],Image((int)frame[(j>=12?72:64)+j],j));
            for(int j=0;j<vectors.Length;j++)cmd.SetGlobalVector(vectors[j],V(36+4*j));
            for(int j=0;j<roadFields.Length;j++)cmd.SetGlobalFloat(roadFields[j],frame[76+j]);
            cmd.SetGlobalFloat("uPhase",frame[1]);
            cmd.SetGlobalFloat("uTime",frame[2]);
            cmd.SetGlobalFloat("uQuality",frame[3]);
            cmd.SetGlobalFloat("uDawn",frame[82]);
            cmd.SetGlobalFloat("_Focal",frame[80]);
            cmd.SetGlobalFloat("uRoadS",frame[6]);
            cmd.SetGlobalVector("uLaneFrame",V(88));
            cmd.SetGlobalVector("_Window",V(8));
            cmd.SetGlobalVector("uTexel",new Vector4(1f/terrainShadow.width,1f/carShadow.width,0,0));
        }

        static Matrix4x4 View(Vector3 eye,Vector3 direction,Vector3 up){
            var back=-direction.normalized;
            var right=Vector3.Cross(up,back).normalized;
            var top=Vector3.Cross(back,right);
            var m=Matrix4x4.identity;
            m.SetRow(0,new Vector4(right.x,right.y,right.z,-Vector3.Dot(right,eye)));
            m.SetRow(1,new Vector4(top.x,top.y,top.z,-Vector3.Dot(top,eye)));
            m.SetRow(2,new Vector4(back.x,back.y,back.z,-Vector3.Dot(back,eye)));
            return m;
        }
        void Project(Matrix4x4 vp,Vector3 eye){
            cmd.SetGlobalMatrix("_ViewClip",vp);
            cmd.SetGlobalVector("cameraPosition",eye);
            GeometryUtility.CalculateFrustumPlanes(vp,planes);
        }
        void Begin(RenderTexture target,Color color,int cubeFace=-1){
            if(cubeFace>=0)cmd.SetRenderTarget(target,0,(CubemapFace)cubeFace);
            else cmd.SetRenderTarget(target);
            cmd.SetViewport(new Rect(0,0,target.width,target.height));
            cmd.ClearRenderTarget(true,true,color);
        }
        static Vector3 Abs(Vector3 a)=>new Vector3(Mathf.Abs(a.x),Mathf.Abs(a.y),Mathf.Abs(a.z));
        void Paint(Draw draw){
            int k=draw.kind,row=draw.row;
            if(k==World&&!GeometryUtility.TestPlanesAABB(planes,draw.bounds))return;
            props.Clear();
            props.SetMatrix("_ObjectWorld",draw.transform);
            if(k==Body||k==Glass){
                props.SetVector("hubs",V(row+20));
                props.SetVector("motion",V(row+24));
                props.SetVector("lean",V(row+52));
                props.SetVector("tyreAngles",V(row+44));
                props.SetVector("wheelSteer",V(row+48));
                props.SetFloat("satin",frame[row+30]);
                props.SetFloat("car",frame[row+31]);
                props.SetVector("paint",V(row+32));
                props.SetVector("alloy",V(row+36));
                props.SetTexture("baseMap",draw.texture);
                props.SetFloat("glassPass",frame[row+41]);
            }else if(k==Plate)props.SetTexture("baseMap",draw.texture);
            else if(k==Lamps)props.SetVector("motion",V(row+24));
            cmd.DrawMesh(draw.mesh,Matrix4x4.identity,passes[k],0,0,props);
        }

        Matrix4x4 Shadow(Vector3 centre,int layers,RenderTexture target,float width,float height,float depth){
            Vector3 sun=V(44);
            Vector3 eye=centre+sun*(.63f*depth);
            var view=View(eye,-sun,Vector3.up);
            if(target==terrainShadow){
                // Pin the sample lattice to the world across infrequent updates.
                float dx=2f*width/target.width,dy=2f*height/target.height;
                view.m03=Mathf.Round(view.m03/dx)*dx;
                view.m13=Mathf.Round(view.m13/dy)*dy;
            }
            var vp=Matrix4x4.Ortho(-width,width,-height,height,.15f,depth)*view;
            Begin(target,Color.white);
            Project(vp,eye);
            foreach(var draw in draws)if((draw.layers&layers)!=0)Paint(draw);
            return vp;
        }
        void Shadows(bool refresh){
            bool pass=frame[1]==1;
            Vector3 p=V(36);
            cmd.SetGlobalFloat("uCasting",1);
            // Unbind maps from their samplers before writing into them again.
            cmd.SetGlobalTexture("uSunMap",Texture2D.whiteTexture);
            cmd.SetGlobalTexture("uCarMap",Texture2D.whiteTexture);
            if(refresh||(p-shadowOrigin).sqrMagnitude>(pass?361:1521)){
                shadowOrigin=p;
                terrainMatrix=Shadow(V(12),2,terrainShadow,pass?72:99,pass?21:77,460);
            }
            var close=Shadow(p+Vector3.up*.75f,4,carShadow,5.25f,pass?2.66f:4.65f,37);
            cmd.SetGlobalMatrix("uSunMatrix",terrainMatrix);
            cmd.SetGlobalMatrix("uCarMatrix",close);
            cmd.SetGlobalTexture("uSunMap",terrainShadow);
            cmd.SetGlobalTexture("uCarMap",carShadow);
            cmd.SetGlobalFloat("uCasting",0);
        }
        void Environment(bool refresh){
            float t=frame[2];
            bool parked=frame[7]>.98f;
            float period=parked?3.25f:frame[3]<.75f?.61f:.225f;
            float fade=frame[3]<.75f?.18f:.122f;
            // The old cube is only free to render into once its contribution
            // has faded. On a slow frame wait for the blend before reusing it.
            if(refresh||t<probeTime||(nextFace==6&&t-probeTime>period&&t-probeSwap>=fade)){
                probeTime=t;
                probeCentre=V(36);
                probeCentre.y+=1.25f;
                nextFace=0;
            }
            if(nextFace<6){
                // All six faces use one origin. Keep sampling the previous complete
                // cube until its replacement is ready, including the roughness mips.
                int end=refresh?6:nextFace+1;
                var proj=Matrix4x4.Perspective(90,1,.36f,82000);
                for(int i=nextFace;i<end;i++){
                    Vector3 up=i==2?Vector3.forward:i==3?Vector3.back:Vector3.down;
                    Begin(probeNext,Color.black,i);
                    Project(proj*View(probeCentre,directions[i],up),probeCentre);
                    foreach(var draw in draws)if(draw.kind<=Road)Paint(draw);
                }
                nextFace=end;
                if(nextFace==6){
                    cmd.GenerateMips(probeNext);
                    var previous=probe;
                    probe=probeNext;
                    probeNext=previous;
                    probeSwap=refresh?t-fade-1f:t;
                }
            }
            float history=nextFace==6?Mathf.Clamp01(1f-(t-probeSwap)/fade):0;
            cmd.SetGlobalTexture("uProbe",probe);
            cmd.SetGlobalTexture("uPreviousProbe",history>0?probeNext:probe);
            cmd.SetGlobalFloat("uProbeHistory",history);
            cmd.SetGlobalFloat("uProbeWeight",.94f);
        }
        // Reflect the view across Ashi or the bay. Project the saved texture with its own
        // matrix even between refreshes to keep the shoreline anchored.
        void Reflection(bool reset){
            Vector3 eye=V(32);
            bool bay=frame[1]==2;
            if(frame[3]<.75f||frame[1]==0||(!bay&&(eye.y> -32f||eye.y<LakeLevel)))return;
            var vp=M(16);
            GeometryUtility.CalculateFrustumPlanes(vp,planes);
            if(!bay&&!GeometryUtility.TestPlanesAABB(planes,new Bounds(new Vector3(1044.5f,LakeLevel,-914.5f),
                new Vector3(1579f,.12f,1655f))))return;
            if(lake==null){
                int w=Mathf.Clamp(frameTarget.width/3,192,768);
                int h=Mathf.Clamp(frameTarget.height/3,128,540);
                lake=Buffer("Water",w,h);
                reset=true;
            }
            float t=frame[2];
            float delay=frame[5]<.2f?.131f:bay?.099f:frame[3]>1f?.032f:.056f;
            if(reset||t-mirrorTime>=delay){
                mirrorTime=t;
                var mirror=Matrix4x4.identity;
                mirror.m11=-1f;mirror.m13=(bay?HarbourLevel:LakeLevel)*2;
                lakeVp=vp*mirror;
                cmd.SetGlobalFloat("uMirror",-1f);
                Begin(lake,Color.black);
                Project(lakeVp,mirror.MultiplyPoint3x4(eye));
                foreach(var draw in draws)if(draw.kind<=Road&&(draw.layers&32)==0)Paint(draw);
            }
            cmd.SetGlobalMatrix("uWaterMatrix",lakeVp);
            cmd.SetGlobalTexture("uLake",lake);
            cmd.SetGlobalFloat("uMirror",1f);
        }
        void Scene(){
            Begin(frameTarget,Color.black);
            Project(M(16),V(32));
            foreach(var d in draws)if(d.kind<=Body)Paint(d);
            foreach(var d in draws)if(d.kind==Plate||d.kind==Contact)Paint(d);
            foreach(var d in draws)if(d.kind==Glass)Paint(d);
            foreach(var d in draws)if(d.kind>=Lamps)Paint(d);
        }
        void Film(){
            cmd.SetGlobalTexture("picture",frameTarget);
            cmd.SetGlobalVector("pixel",new Vector4(1f/frameTarget.width,1f/frameTarget.height,0,0));
            if(frame[3]>=.75f){
                Begin(highlights,Color.clear);
                cmd.DrawMesh(quad,Matrix4x4.identity,passes[11],0,0);
            }
            cmd.SetRenderTarget(BuiltinRenderTextureType.CameraTarget);
            cmd.SetViewport(new Rect(0,0,Screen.width,Screen.height));
            cmd.SetGlobalTexture("bloom",frame[3]<.75f?(Texture)Texture2D.blackTexture:highlights);
            cmd.SetGlobalFloat("power",frame[4]+.18f*Mathf.Clamp01((frame[5]-35)/35));
            cmd.SetGlobalFloat("clock",frame[2]);
            cmd.SetGlobalFloat("phase",frame[1]);
            cmd.DrawMesh(quad,Matrix4x4.identity,passes[10],0,0);
        }
        void Update(){
            cmd.Clear();
            if(Read()){
                bool reset=Allocate()||frame[10]!=0;
                Configure();
                cmd.SetGlobalTexture("uLake",Texture2D.blackTexture);
                cmd.SetGlobalFloat("uMirror",0f);
                Shadows(reset);
                Environment(reset);
                Reflection(reset);
                Scene();
                hasImage=true;
                if(!reported||frame[81]!=0)readyToPresent=true;
            }
            if(hasImage)Film();
        }
        void OnPostRender(){
            if(!readyToPresent)return;
            readyToPresent=false;
            if(!reported)Debug.Log($"TOUGE_FRAME {draws.Count} draws, {pictures.Count} maps, {Screen.width}x{Screen.height}");
            reported=true;
            TougePresent();
        }
        void OnDestroy(){
            if(lens)lens.RemoveCommandBuffer(CameraEvent.AfterEverything,cmd);
            cmd.Dispose();
            foreach(var pair in surfaces)pair.Value.Release();
            foreach(var pair in pictures)Destroy(pair.Value.texture);
            foreach(var m in passes)if(m)Destroy(m);
            Drop(terrainShadow);Drop(carShadow);Drop(frameTarget);Drop(probe);Drop(probeNext);Drop(highlights);Drop(lake);
            if(quad)Destroy(quad);
        }
    }
}
