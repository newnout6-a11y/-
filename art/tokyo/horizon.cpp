// Offline height-field renderer. Input is a north-up float DEM, never a
// screenshot or an artist's sky image. It includes distant shadowing and
// a visibility-weighted diffuse term before folding in aerial perspective.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <vector>

using std::min;
using std::max;
using std::cos;
using std::sin;
using std::sqrt;
using std::tan;
using std::exp;
using std::pow;
using std::atan2;
constexpr float pi=3.141592653589793f;
constexpr float rad=pi/180.f;
struct Rgb {
  float r,g,b;
  Rgb operator+(Rgb c)const{return {r+c.r,g+c.g,b+c.b};}
  Rgb operator*(float k)const{return {r*k,g*k,b*k};}
  Rgb operator*(Rgb c)const{return {r*c.r,g*c.g,b*c.b};}
};
float sat(float a){return std::clamp(a,0.f,1.f);}
float smooth(float a){a=sat(a);return a*a*(3-2*a);}
Rgb mix(Rgb a,Rgb b,float t){return a*(1-t)+b*t;}
uint32_t hash(int x,int y){
  uint32_t h=uint32_t(x)*312593901u+uint32_t(y)*701074991u;
  h^=h>>16;h*=0x7feb352du;h^=h>>15;h*=0x846ca68bu;h^=h>>16;
  return h;
}
float noise(float x,float y){
  int i=int(x), j=int(y);
  float u=smooth(x-i),v=smooth(y-j);
  auto q=[](int i,int j){return (hash(i,j)&65535)*(.000015259f)-.5f;};
  return (q(i,j)*(1-u)+q(i+1,j)*u)*(1-v)+(q(i,j+1)*(1-u)+q(i+1,j+1)*u)*v;
}
struct Terrain{
  int width,height;float px,py,meters,camera,sun,alt,rotation;
  std::vector<float> z;
  std::vector<Rgb> lit;
  float at(int x,int y)const{return z[std::clamp(y,0,height-1)*width+std::clamp(x,0,width-1)];}
  template<class T> T sample(const std::vector<T>&data,float x,float y)const{
    int k=int(y)*width+int(x);
    const float a=x-int(x),b=y-int(y);
    return (data[k]*(1-a)+data[k+1]*a)*(1-b)+(data[k+width]*(1-a)+data[k+width+1]*a)*b;
  }
  float horizon(int i,int j,float dx,float dy,float limit)const{
    float h=at(i,j)+1.8f,slope=-.65f;
    for(float d=1.5f;d<=limit;d=d*1.28f+1.75f){
      int x=int(i+d*dx+.5f),y=int(j+d*dy+.5f);
      if(x<=0||y<=0||x>=width-1||y>=height-1)break;
      slope=max(slope,(at(x,y)-h)/(meters*d));
    }
    return slope;
  }
  void illuminate(){
    const float bearing=sun-rotation;
    const float sx=sin(bearing),sy=-cos(bearing);
    lit.resize(z.size());
    #pragma omp parallel for schedule(dynamic,8)
    for(int j=0;j<height;j++){
      for(int i=0;i<width;i++){
        float h=at(i,j);
        float x=(at(i-1,j)-at(i+1,j))/(2*meters),y=(at(i,j-1)-at(i,j+1))/(2*meters);
        float nz=1/sqrt(1+x*x+y*y);
        float sky=1;
        for(int k=0;k<8;k++){
          float theta=k*pi*.25f;
          float hzn=max(0.f,horizon(i,j,cos(theta),sin(theta),80.f));
          sky-=hzn*hzn/(1+hzn*hzn)*.125f;
        }
        float out=smooth((tan(alt)-horizon(i,j,sx,sy,710.f))/.024f+.5f);
        float e=max(0.f,nz*((sx*x+sy*y)*cos(alt)+sin(alt)))*out;
        float tex=noise(i*.41f,j*.44f)*.5f+noise(i*.16f,j*.23f)*.6f+noise(i*.056f,j*.052f)*.54f;
        Rgb albedo=mix({.061f,.072f,.049f},{.24f,.153f,.088f},sat(.28f+tex));
        float tundra=smooth((h+tex*400-1920)/540);
        albedo=mix(albedo,Rgb{.14f,.137f,.144f}*(.88f+tex*.28f),tundra);
        float snow=smooth((h+tex*405+365*(nz-.91f)+200*y-2740)/195);
        albedo=mix(albedo,{.92f,.899f,.86f},snow);
        Rgb diffuse=Rgb{.31f,.351f,.455f}*(sky*(.6f+.4f*nz))+Rgb{1.46f,.93f,.47f}*e;
        Rgb bounce=Rgb{.024f,.018f,.011f}*(.3f+(1-sky)*.92f);
        lit[j*width+i]=albedo*(diffuse+bounce);
      }
    }
  }
  Rgb fog(Rgb c,float depth,float height,float az)const{
    float low=exp(-max(0.f,height-970.f)/1850.f);
    float optical=depth*(.000018f+.000032f*low);
    float a=1-exp(-optical);
    float g=pow(max(0.f,cos(az-sun)),7.f);
    Rgb mist=mix({.235f,.306f,.42f},{.565f,.435f,.32f},g);
    return mix(c,mist,a);
  }
};

int main(){
  auto f=std::fopen("dem.raw","rb");
  if(!f)return 2;
  Terrain t{};
  int w=0,h=0;
  if(fscanf(f,"%d %d %f %f %f %f %f %f %f %d %d",&t.width,&t.height,&t.px,&t.py,
       &t.meters,&t.camera,&t.sun,&t.alt,&t.rotation,&w,&h)!=11)return 3;
  int ch=std::fgetc(f);
  if(ch!='\n')return 4;
  t.z.resize(t.width*t.height);
  if(fread(t.z.data(),sizeof(float),t.z.size(),f)!=t.z.size())return 5;
  fclose(f);
  t.illuminate();
  std::vector<Rgb> output(w*h,{-1,-1,-1});
  #pragma omp parallel for schedule(dynamic,64)
  for(int i=0;i<w;i++){
    const float az=((i+.5f)/w-.25f)*pi*2;
    const float dx=sin(az-t.rotation)/t.meters,dy=-cos(az-t.rotation)/t.meters;
    int top=h;
    for(float d=520;d<65000.f;d+=min(20.f,d*.0037f)){
      const float x=t.px+dx*d,y=t.py+dy*d;
      if(x<=1||y<=1||x>=t.width-2||y>=t.height-2)break;
      float elev=t.sample(t.z,x,y);
      // Windbreaks on the nearer ridges break up the sampled DEM silhouette.
      const float local=sat((4500-d)/3500);
      elev+=(3+6*local)*noise(20000+x*4.9f,20000+y*4.9f);
      const float angle=atan2(elev-t.camera-d*d/12742000.f,d);
      int row=std::clamp(int(h*.5f-w*angle/(2*pi)),0,h);
      if(row>=top)continue;
      Rgb shaded=t.sample(t.lit,x,y);
      shaded=shaded*(1+local*.35f*noise(3000+x*5,3000+y*5));
      Rgb c=t.fog(shaded,d,elev,az);
      for(int k=row;k<top;k++)output[k*w+i]=c;
      top=row;
    }
  }
  auto out=std::fopen("ridge.raw","wb");
  if(!out)return 6;
  if(fwrite(output.data(),sizeof(Rgb),output.size(),out)!=output.size())return 7;
  fclose(out);
  return 0;
}
