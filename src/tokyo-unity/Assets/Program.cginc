// One world-space convention on the two targets: +y up, -z forward.
// All clip-space matrices below target OpenGL ES 3 as used by Unity Web.
struct Vertex {
    float3 p : POSITION;
    float3 n : NORMAL;
    float2 st : TEXCOORD0;
    float4 data : TEXCOORD1;
};
struct Fragment {
    float4 pos : SV_POSITION;
    float3 world : TEXCOORD0;
    float3 n : TEXCOORD1;
    float2 st : TEXCOORD2;
    float4 data : TEXCOORD3;
    float3 local : TEXCOORD4;
};
float4x4 _ViewClip,_ObjectWorld;
float2 _Window;
float _Focal;
#if defined(TG_BRIGHT)
    sampler2D picture;
    float2 pixel;
    float4 fragmentMain(Fragment i,bool frontFace:SV_IsFrontFace):SV_Target{
        float3 sum=0.;
        for(int x=-1;x<=1;x+=2){
            for(int y=-1;y<=1;y+=2){
                float3 c=tex2D(picture,i.st+float2(x,y)*pixel).rgb;
                sum+=max(0.,c*c*2.2-.188);
            }
        }
        return float4(sum*.25,1.);
    }
#elif defined(TG_COMPOSITE)
    #include "SharedShaders/composite.cginc"
#else
    #include "SharedShaders/Air.cginc"
    #if defined(TG_SMOKE)
        #include "SharedShaders/Smoke.cginc"
        float4 fragmentMain(Fragment i,bool frontFace:SV_IsFrontFace):SV_Target{
            return puff(i.st,i.data,i.world,i.n.x);
        }
    #elif defined(TG_AUTO)
        float4 hubs;
        float4 lean;
        float2 wheelSteer;
        float4 tyreAngles;
        #include "SharedShaders/auto.frag.cginc"
    #elif defined(TG_STATIC)
        #include "SharedShaders/city.cginc"
    #elif defined(TG_ROAD)
        #include "SharedShaders/asphalt.cginc"
    #else
        float4 motion;
        sampler2D baseMap;
        float4 fragmentMain(Fragment i,bool frontFace:SV_IsFrontFace):SV_Target{
          #if defined(TG_DOME)
            return float4(outputLight(sky(normalize(i.local))),1.);
          #elif defined(TG_TAG)
            float3 enamel=linearize(tex2D(baseMap,float2(i.st.x,1.-i.st.y)).rgb);
            return float4(outputLight(enamel*float3(.79,.76,.664)),1.);
          #elif defined(TG_SHADE)
            if(i.data.x>0.){
                float edge=abs(i.st.x-.5);
                float width=1.-smoothstep(.32,.5,edge);
                float wear=.82+.18*sin(i.st.x*52.)*sin(.61*i.st.y+1.2);
                return float4(.009,.008,.012,.5*width*wear*i.data.x);
            }
            float2 p=max(float2(0,0),abs(i.st-.5)-float2(.239,.316));
            return float4(0.,.002,.013,.86*(1.-smoothstep(0.,.174,length(p))));
          #else
            float2 p=i.st-.5;
            float r=length(p);
            float k=pow(max(0.,1.-r*2.),4.)*.53+1.55*exp(-r*r*560.);
            k+=.123*exp(-abs(p.y)*178.-abs(p.x)*6.);
            return float4(k*i.data.rgb,1.);
          #endif
        }
    #endif
#endif
float2 turn(float2 p,float a){
    float c=cos(a),s=sin(a);
    return float2(p.x*c-p.y*s,p.y*c+p.x*s);
}
Fragment vertexMain(Vertex v){
    Fragment o=(Fragment)0;
    float3 p=v.p,n=v.n;
    o.st=v.st;
    o.data=v.data;
#if defined(TG_COMPOSITE) || defined(TG_BRIGHT)
    o.pos=float4(v.p.xy,0.,1.);
    return o;
#else
    #if defined(TG_AUTO)
        o.data.xy=floor(v.data.xy*float2(31.875,7.96875)+.5);
        if(o.data.y>.5){
            bool front=o.data.y<2.5;
            float side=fmod(o.data.y,2.)<.5?1.:-1.;
            float3 pivot=float3(hubs.z*side,hubs.w,front?hubs.x:hubs.y);
            p-=pivot;
            float spin=front?(side<0.?tyreAngles.x:tyreAngles.y):(side<0.?tyreAngles.z:tyreAngles.w);
            if(o.data.x==10.)spin=0.; // Brake caliper follows steering only.
            p.yz=turn(p.yz,-spin); n.yz=turn(n.yz,-spin);
            if(front){
                float lockAngle=side<0.?wheelSteer.x:wheelSteer.y;
                p.xz=turn(p.xz,lockAngle); n.xz=turn(n.xz,lockAngle);
            }
            p+=pivot;
            p.y+=lean.w;
        }else{
            p.y-=.39;
            p.xy=turn(p.xy,lean.x); n.xy=turn(n.xy,lean.x);
            p.yz=turn(p.yz,lean.y); n.yz=turn(n.yz,lean.y);
            p.y+=.39+lean.z;
        }
    #endif
    // Keep material-space features such as headlamp rings on the body.
    o.local=v.p;
    o.world=mul(_ObjectWorld,float4(p,1.)).xyz;
    o.n=mul((float3x3)_ObjectWorld,n);
    #if defined(TG_STATIC)
        if(v.data.w==88.){
          float blade=(sin(1.56*uTime+o.world.x*.38+o.world.z*.21)+.57*sin(2.16*uTime+o.world.z*.79));
          o.world.x+=blade*.047*max(.0,v.data.r-.48);
        }else if(floor(v.data.w)==85.){
          float2 view=cameraPosition.xz-o.world.xz;
          o.world.xz+=float2(view.y,-view.x)*v.n.x/max(.001,length(view));
          o.n.x=sign(v.n.x);
        }else if(floor(v.data.w)==83.||v.data.w==60.||v.data.w==61.){
          // A broad gust moves a branch as a whole. Fine motion only
          // affects the blades, avoiding a visible crack where stems fork.
          float wave=sin(.91*uTime+o.world.x*.33+o.world.z*.28)+.57*sin(1.37*uTime+o.world.z*.31);
          float gust=(v.data.w==61.?.012:v.data.w==60.?.026:.036)*wave;
          o.world.x+=gust;
          o.world.z+=gust*.39;
        }
    #endif
    #if defined(TG_DOME)
        o.world=p+cameraPosition;
    #endif
    o.pos=mul(_ViewClip,float4(o.world,1.));
    #if defined(TG_DOME)
        o.pos.z=o.pos.w;
    #elif defined(TG_SMOKE) || defined(TG_POINTS) || defined(TG_LAMPS)
        float size=0.;
        #if defined(TG_SMOKE)
            size=v.data.y>.001?v.data.x:0.;
            o.data.y*=smoothstep(.74,2.16,o.pos.w);
        #elif defined(TG_LAMPS)
            float id=v.data.x;
            bool back=id==1.||id==3.;
            float3 d=mul((float3x3)_ObjectWorld,float3(0.,0.,back?1.:-1.));
            float focus=smoothstep(.17,.93,dot(d,normalize(cameraPosition-o.world)));
            size=id>1.?.31:back?.39:.56;
            o.data.rgb=back?float3(1.,.041,.016)*(.054+motion.z*.53):float3(.79,.89,1.)*uLamps.x*.46;
            if(id>1.)o.data.rgb=float3(1.,.44,.025)*(motion.w*p.x>.01?1.:0.);
            o.data.rgb*=focus;
        #else
            size=abs(v.data.w);
            o.data.rgb*=1.-smoothstep(180.,460.,o.pos.w);
            if(v.data.w<0.)o.data.rgb*=smoothstep(.25,.4,sin(uTime*3.+p.y*.015));
        #endif
        float span=clamp(size*_Window.y*_Focal*.5/max(.05,o.pos.w),0.,256.);
        #if defined(TG_SMOKE)
            if(v.data.z>1.5&&v.data.z<2.5){
                // Project spark velocity so the hot core and its tail align
                // with the collision, including side and reverse views.
                float4 tip=mul(_ViewClip,float4(o.world+v.n*.018,1.));
                float2 ray=(tip.xy/max(.05,tip.w)-o.pos.xy/max(.05,o.pos.w))*_Window*.5;
                float stretch=max(1.,length(ray));
                float2 dir=ray/stretch;
                float2 along=dir*(v.st.x-.5)*clamp(stretch,2.,44.);
                float2 crosswise=float2(-dir.y,dir.x)*(v.st.y-.5)*max(1.6,span);
                o.pos.xy+=(along+crosswise)*2./_Window*o.pos.w;
            }else
        #endif
        o.pos.xy+=(v.st-.5)*2.*span/_Window*o.pos.w;
        o.pos.z-=.003;
    #endif
    return o;
#endif
}
