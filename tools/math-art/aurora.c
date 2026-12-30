/* Northern lights by ray marching (after Lawlor and Genetti 2011): thin curtains of falling electrons, folded by a flow, follow
   the magnetic field; along each field line the air glows with its real colours at its real heights: green oxygen
   (557.7 nm, brightest near 110-120 km), red oxygen (630 nm, above 200 km), blue-violet nitrogen (N2+, at the lower edge).
   The light along every view ray is added up through heights 88-330 km over a round Earth.
   Usage: aurora OUT W H MODE SEED ...  MODE p: perspective F_PX CX CY (pixels, level camera; CY = the horizon row)
                                        MODE e: equirect, the upper half only (H rows from the zenith to the horizon)
   Output: float32 RGB, linear */
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <stdint.h>
#include <omp.h>
static uint32_t rs=1;static inline float rnd(void){rs^=rs<<13;rs^=rs>>17;rs^=rs<<5;return (rs>>8)*(1.0f/16777216.0f);}
static float hsh(int i,int s){uint32_t h=(uint32_t)i*374761393u+(uint32_t)s*668265263u;h=(h^(h>>13))*1274126177u;h^=h>>16;return (h&0xffffff)/16777215.f;}
static float n1(float x,int s){int i=(int)floorf(x);float f=x-i;f=f*f*(3-2*f);return hsh(i,s)*(1-f)+hsh(i+1,s)*f;}
static float f1(float x,int s,int o){float a=.5f,v=0,t=0;while(o--){v+=a*n1(x,s+o*7);t+=a;x*=2.1f;a*=.55f;}return v/t;}
#define N 4096
static float *I0,*E0;static const float X0=-420,Y0=120,SZ=840;              /* km covered by the footprint grid */
static void splat(float x,float y,float w,float in,float en){float g=N/SZ;int r=(int)ceilf(w*2.6f*g);int cx=(int)((x-X0)*g),cy=(int)((y-Y0)*g);if(r<1)r=1;
  for(int j=cy-r;j<=cy+r;j++)for(int i=cx-r;i<=cx+r;i++){if(i<0||j<0||i>=N||j>=N)continue;float dx=(i+.5f)/g+X0-x,dy=(j+.5f)/g+Y0-y,k=expf(-(dx*dx+dy*dy)/(2*w*w))*in;I0[(long)j*N+i]+=k;E0[(long)j*N+i]+=k*en;}}
static float ex(float z,float a,float b){return z<a?0:expf(-(z-a)/b);}
int main(int c,char**v){int W=atoi(v[2]),H=atoi(v[3]);char md=v[4][0];int seed=atoi(v[5]);float F=0,CX=0,CY=0;if(md=='p'){F=atof(v[6]);CX=atof(v[7]);CY=atof(v[8]);}
  I0=calloc((long)N*N,4);E0=calloc((long)N*N,4);rs=seed*7919+13;
  /* the curtains: long arcs from east to west with folds of several sizes; each has its own brightness and height */
  float KG=getenv("KG")?atof(getenv("KG")):1,KR=getenv("KR")?atof(getenv("KR")):1,KB=getenv("KB")?atof(getenv("KB")):1;float TM=getenv("TM")?atof(getenv("TM")):0;int arcs=2;float ay[2]={330,560},ai[2]={1.f,.35f};
  for(int k=0;k<arcs;k++){int sd=seed*31+k*101;float px=0,py=0;int st=0;
    for(float s=-440;s<440;s+=.08f){
      float bend=135*(f1(s/210+9+.05f*TM,sd,2)-.5f)*2,fold=34*(f1(s/46+4+.45f*TM,sd+1,3)-.5f)*2,fx=20*(f1(s/38+70+.5f*TM,sd+2,3)-.5f)*2,cu=5*(f1(s/7.5f+30+1.6f*TM,sd+3,3)-.5f)*2,cx=4*(f1(s/6.5f+60+1.8f*TM,sd+4,3)-.5f)*2;
      float x=s+fx+cx,y=ay[k]+bend+fold+cu;float ds=st?hypotf(x-px,y-py):.1f;px=x;py=y;st=1;
      float broad=.05f+4.2f*powf(f1(s/70+20+.30f*TM,sd+5,2),3.f),ray=.35f+1.5f*powf(f1(s/2.6f+3+4.3f*TM,sd+6,3),2.2f)+.5f*powf(f1(s/.55f+8+9.1f*TM,sd+7,2),2);
      float en=.55f+.9f*f1(s/18+12+.8f*TM,sd+8,3)-.25f*(ray-.8f);
      splat(x,y,.34f+.5f*f1(s/12,sd+9,2),ai[k]*broad*ray*ds*6,en);
      if(((int)(s*10))%6==0)splat(x,y+4,9,ai[k]*broad*.05f*.6f,en);}}                                      /* the faint glow around a curtain */
  float*O=calloc((long)W*H*3,4);const float RE=6371,dip=tanf(77.5f*(float)M_PI/180);
  #pragma omp parallel for schedule(dynamic,2)
  for(int j=0;j<H;j++)for(int i=0;i<W;i++){float dx,dy,dz;if(md=='p'){dx=(i+.5f-CX)/F;dy=1;dz=(CY-(j+.5f))/F;}else{float az=((i+.5f)/W-.5f)*2*(float)M_PI,el=(1-(j+.5f)/H)*(float)M_PI/2;dx=sinf(az)*cosf(el);dy=cosf(az)*cosf(el);dz=sinf(el);}
    float L=sqrtf(dx*dx+dy*dy+dz*dz);dx/=L;dy/=L;dz/=L;if(dz<.012f||dy<=0)continue;float ch=sqrtf(dx*dx+dy*dy);
    /* where the ray reaches a height z over the round Earth */
    float tz[2],zz[2]={88,330};for(int k=0;k<2;k++){float b=RE*dz;tz[k]=-b+sqrtf(b*b+2*RE*zz[k]+zz[k]*zz[k]);}
    float g=0,r=0,b=0,dt=.55f;float t=tz[0]+dt*hsh(i*7919+j,3);for(;t<tz[1];t+=dt){float z=t*dz+t*t*ch*ch/(2*RE),x=t*dx,y=t*dy-(z-110)/dip;     /* field lines lean */
      float gx=(x-X0)*N/SZ-.5f,gy=(y-Y0)*N/SZ-.5f;int X=(int)floorf(gx),Y=(int)floorf(gy);if(X<0||Y<0||X>=N-1||Y>=N-1)continue;float fx=gx-X,fy=gy-Y;long q=(long)Y*N+X;
      float in=(I0[q]*(1-fx)+I0[q+1]*fx)*(1-fy)+(I0[q+N]*(1-fx)+I0[q+N+1]*fx)*fy;if(in<1e-5f)continue;
      float en=((E0[q]*(1-fx)+E0[q+1]*fx)*(1-fy)+(E0[q+N]*(1-fx)+E0[q+N+1]*fx)*fy)/in;
      float lo=112-13*en,up=1/(1+expf(-(z-lo)/1.6f));                                                 /* harder electrons reach lower */
      g+=in*dt*up*(ex(z,lo,16+9/fmaxf(en,.3f))+.10f*ex(z,lo,62));
      r+=in*dt*up*.028f*expf(-(z-225)*(z-225)/(2*52*52));
      b+=in*dt*(.34f*expf(-(z-lo-2)*(z-lo-2)/(2*4.5f*4.5f))*en+.045f*expf(-(z-165)*(z-165)/(2*48*48)));}
    float el=asinf(dz),am=1/(dz+.025f),T=expf(-.055f*am);                                             /* thinner through the low air */
    g*=KG;r*=KR;b*=KB;float*o=&O[((long)j*W+i)*3];o[0]=T*(.10f*g+1.0f*r+.62f*b);o[1]=T*(1.0f*g+.06f*r+.16f*b);o[2]=T*(.42f*g+.34f*r+1.0f*b);(void)el;}
  FILE*f=fopen(v[1],"wb");fwrite(O,4,(long)W*H*3,f);fclose(f);double mx=0,av=0;for(long i=0;i<(long)W*H*3;i++){av+=O[i];if(O[i]>mx)mx=O[i];}printf("max %.3f mean %.4f\n",mx,av/((double)W*H*3));return 0;}
