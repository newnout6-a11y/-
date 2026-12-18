using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Unity.Collections.LowLevel.Unsafe;
using UnityEngine;
using UnityEngine.Rendering;

namespace Touge
{
    public sealed partial class Runtime
    {
        // See graphics/unity.ts. No JSON or per-vertex marshaling in the frame loop.
        const int Header=112, Row=56, Limit=768;
        const int Sky=0, World=1, Road=2, Body=3, Glass=4, Plate=5, Contact=6, Lamps=7, Smoke=8, Lights=9;
        readonly float[] frame=new float[Header+Limit*Row];
        readonly Dictionary<int,Surface> surfaces=new Dictionary<int,Surface>();
        readonly Dictionary<int,Picture> pictures=new Dictionary<int,Picture>();
        readonly List<int> expired=new List<int>();
        readonly List<Draw> draws=new List<Draw>(128);
        int stamp;
        sealed class Surface
        {
            internal Mesh mesh;
            internal int last, version=-1;
        }
        sealed class Picture
        {
            internal Texture2D texture;
            internal int last;
        }
        struct Draw
        {
            internal Mesh mesh;
            internal Matrix4x4 transform;
            internal Texture texture;
            internal int kind, row, layers;
        }
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern int TougeRead(IntPtr buffer,int length);
        [DllImport("__Internal")] static extern void TougePresent();
        [DllImport("__Internal")] static extern void TougeCopy(int id,IntPtr vertices,IntPtr indices);
        [DllImport("__Internal")] static extern int TougeSize(int id);
        [DllImport("__Internal")] static extern int TougeImage(int id,IntPtr handle,int mip);
#else
        static int TougeRead(IntPtr buffer,int length)=>0;
        static void TougePresent(){}
        static void TougeCopy(int id,IntPtr vertices,IntPtr indices){}
        static int TougeSize(int id)=>0;
        static int TougeImage(int id,IntPtr handle,int mip)=>0;
#endif

        Vector4 V(int offset)=>new Vector4(frame[offset],frame[offset+1],frame[offset+2],frame[offset+3]);
        Matrix4x4 M(int offset)=>new Matrix4x4(V(offset),V(offset+4),V(offset+8),V(offset+12));
        static readonly VertexAttributeDescriptor[] layout={
            new VertexAttributeDescriptor(VertexAttribute.Position,VertexAttributeFormat.Float32,3),
            new VertexAttributeDescriptor(VertexAttribute.Normal,VertexAttributeFormat.Float32,3),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord0,VertexAttributeFormat.Float32,2),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord1,VertexAttributeFormat.Float32,4)
        };

        unsafe Mesh Acquire(int row)
        {
            int id=(int)frame[row+1],version=(int)frame[row+43];
            bool dynamicMesh=(int)frame[row]==Smoke||((int)frame[row]==Contact&&version>0);
            if (!surfaces.TryGetValue(id,out var asset))
            {
                asset=new Surface{mesh=new Mesh { name="Span "+id }};
                surfaces.Add(id,asset);
                if (dynamicMesh) asset.mesh.MarkDynamic();
            }
            asset.last=stamp;
            if (asset.version==version) return asset.mesh;
            int vertices=(int)frame[row+2],indices=(int)frame[row+3];
            var data=Mesh.AllocateWritableMeshData(1);
            var source=data[0];
            source.SetVertexBufferParams(vertices,layout);
            source.SetIndexBufferParams(indices,IndexFormat.UInt32);
            var vb=source.GetVertexData<float>();
            var ib=source.GetIndexData<uint>();
            TougeCopy(id,(IntPtr)NativeArrayUnsafeUtility.GetUnsafePtr(vb),(IntPtr)NativeArrayUnsafeUtility.GetUnsafePtr(ib));
            source.subMeshCount=1;
            source.SetSubMesh(0,new SubMeshDescriptor(0,indices),MeshUpdateFlags.DontValidateIndices);
            Mesh.ApplyAndDisposeWritableMeshData(data,asset.mesh,MeshUpdateFlags.DontValidateIndices);
            asset.mesh.RecalculateBounds();
            if (!dynamicMesh) asset.mesh.UploadMeshData(true);
            asset.version=version;
            return asset.mesh;
        }

        Texture Image(int id, int channel=-1)
        {
            if(id==0)return Texture2D.whiteTexture;
            if(!pictures.TryGetValue(id,out var image))
            {
                int size=TougeSize(id),width=size>>16,height=size&65535;
                if(width<=0||height<=0)throw new InvalidOperationException($"Missing image {id}");
                var tex=new Texture2D(width,height,TextureFormat.RGBA32,true,true) {
                    name="Map "+id,
                    wrapModeU=TextureWrapMode.Repeat,
                    wrapModeV=(channel==0||channel>=8)?TextureWrapMode.Clamp:TextureWrapMode.Repeat,
                    filterMode=FilterMode.Trilinear,
                    anisoLevel=(channel==3||channel==5||channel==6)?8:channel==10?4:2
                };
                tex.Apply(false,true);
                if(TougeImage(id,tex.GetNativeTexturePtr(),1)!=1)throw new InvalidOperationException($"GPU image {id}");
                image=new Picture { texture=tex };
                pictures.Add(id,image);
            }
            image.last=stamp;
            return image.texture;
        }

        unsafe bool Read()
        {
            int token;
            fixed(float* ptr=frame)token=TougeRead((IntPtr)ptr,frame.Length);
            if(token==0)return false;
            stamp++;
            draws.Clear();
            int count=(int)frame[0];
            if(count>Limit||count<1)throw new InvalidOperationException("Empty view");
            for(int i=0;i<count;i++){
                int row=Header+i*Row;
                var item=new Draw {
                    row=row,kind=(int)frame[row],layers=(int)frame[row+42],transform=M(row+4),
                    mesh=Acquire(row),texture=Image((int)frame[row+40])
                };
                draws.Add(item);
            }
            if((stamp&15)==0)Prune();
            return true;
        }
        void Prune(){
            // Keep one neighbouring tile resident across a boundary, but never
            // retain an entire track as the driver progresses or changes route.
            expired.Clear();
            foreach(var pair in surfaces)if(stamp-pair.Value.last>18)expired.Add(pair.Key);
            foreach(int id in expired){Destroy(surfaces[id].mesh);surfaces.Remove(id);}
            expired.Clear();
            foreach(var pair in pictures)if(stamp-pair.Value.last>18)expired.Add(pair.Key);
            foreach(int id in expired){Destroy(pictures[id].texture);pictures.Remove(id);}
        }
    }
}
