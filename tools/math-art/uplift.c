/* A mountain range grown the way ranges grow: the land is lifted a little every step and the streams cut it down
   (stream power law dh/dt = U - K A^m S, solved implicitly down each drainage tree: Braun and Willett 2013), and slopes steeper
   than the rock can hold slide. Gives real ridge lines, spurs and side valleys. Output: float32 heights in metres, row by row
   from the near side (the lake shore). Usage: uplift OUT NX NY CELL_M SEED ITERS */
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <stdint.h>
static uint32_t rs=1;static inline float rnd(void){rs^=rs<<13;rs^=rs>>17;rs^=rs<<5;return (rs>>8)*(1.0f/16777216.0f);}
static int P[512];static void seedp(int s){int i,j,t;rs=s*2654435761u+1;for(i=0;i<256;i++)P[i]=i;for(i=255;i>0;i--){j=(int)(rnd()*(i+1));t=P[i];P[i]=P[j];P[j]=t;}for(i=0;i<256;i++)P[256+i]=P[i];}
static float fd(float t){return t*t*t*(t*(t*6-15)+10);}
static float gr(int h,float x,float y){h&=15;float a=h*0.39269908f;return cosf(a)*x+sinf(a)*y;}
static float pn(float x,float y){int X=(int)floorf(x),Y=(int)floorf(y);x-=X;y-=Y;X&=255;Y&=255;float u=fd(x),v=fd(y);int A=P[X]+Y,B=P[X+1]+Y;
  float a=gr(P[A],x,y),b=gr(P[B],x-1,y),c=gr(P[A+1],x,y-1),d=gr(P[B+1],x-1,y-1);return 1.5f*((a+(b-a)*u)+((c+(d-c)*u)-(a+(b-a)*u))*v);}
static float fbm(float x,float y,int o){float s=0,a=.5f;while(o--){s+=a*pn(x,y);x=x*2.03f+17.1f;y=y*2.03f+9.7f;a*=.5f;}return s;}
static float ss(float a,float b,float x){x=(x-a)/(b-a);if(x<0)x=0;if(x>1)x=1;return x*x*(3-2*x);}
static int FL=1;static float jit(int x,int y,int k){uint32_t h=(uint32_t)x*374761393u+(uint32_t)y*668265263u+(uint32_t)k*2246822519u;h=(h^(h>>13))*1274126177u;h^=h>>16;return ((h&0xffff)/65535.f-.5f)*.8f;}
static float KK=1.9e-5f,SMX=1.f;
static const int DX[8]={1,1,0,-1,-1,-1,0,1},DY[8]={0,1,1,1,0,-1,-1,-1};
/* closed hollows are filled up to their lowest way out (priority flood, Barnes 2014), so every stream reaches the lake */
typedef struct{float z;int i;}HE;static HE*hp;static int hn_;static void push(float z,int i){int k=hn_++;while(k&&hp[(k-1)/2].z>z){hp[k]=hp[(k-1)/2];k=(k-1)/2;}hp[k].z=z;hp[k].i=i;}
static HE pop(void){HE r=hp[0],l=hp[--hn_];int k=0;for(;;){int a=2*k+1;if(a>=hn_)break;if(a+1<hn_&&hp[a+1].z<hp[a].z)a++;if(hp[a].z>=l.z)break;hp[k]=hp[a];k=a;}hp[k]=l;return r;}
static void flood(float*h,float*U,int NX,int NY){int N=NX*NY;char*d=calloc(N,1);hp=malloc(sizeof(HE)*(N+8));hn_=0;for(int i=0;i<N;i++){int x=i%NX,y=i/NX;if(x==0||y==0||x==NX-1||y==NY-1||U[i]<=0){d[i]=1;if(x==0||y==0||x==NX-1||y==NY-1||U[i-1]>0||U[i+1]>0||U[i-NX]>0||U[i+NX]>0)push(h[i],i);}}
  while(hn_){HE e=pop();int i=e.i,x=i%NX,y=i/NX;for(int k=0;k<8;k++){int X=x+DX[k],Y=y+DY[k];if(X<0||Y<0||X>=NX||Y>=NY)continue;int j=Y*NX+X;if(d[j])continue;d[j]=1;if(h[j]<h[i]+.02f)h[j]=h[i]+.02f+.01f*rnd();push(h[j],j);}}
  free(d);free(hp);}
static void evolve(float*h,float*U,float*Kf,float*Sm,int NX,int NY,float cell,int it,float dt){int N=NX*NY,i,k;int*rc=malloc(4*N),*st=malloc(4*N),*cnt=malloc(4*(N+1)),*don=malloc(4*N);float*A=malloc(4*N),*ds=malloc(4*N);
  for(int n=0;n<it;n++){if(n%FL==0)flood(h,U,NX,NY);
    for(i=0;i<N;i++){int x=i%NX,y=i/NX;rc[i]=i;ds[i]=cell;A[i]=cell*cell;if(x==0||y==0||x==NX-1||y==NY-1||U[i]<=0)continue;float best=0,jx=jit(x,y,1),jy=jit(x,y,2);
      for(k=0;k<8;k++){int j=i+DY[k]*NX+DX[k];int X=x+DX[k],Y=y+DY[k];float ex=DX[k]+jit(X,Y,1)-jx,ey=DY[k]+jit(X,Y,2)-jy,d=cell*sqrtf(ex*ex+ey*ey),s=(h[i]-h[j])/d*(.97f+.06f*rnd());if(s>best){best=s;rc[i]=j;ds[i]=d;}}}
    memset(cnt,0,4*(N+1));for(i=0;i<N;i++)if(rc[i]!=i)cnt[rc[i]+1]++;for(i=0;i<N;i++)cnt[i+1]+=cnt[i];
    {int*fil=calloc(N,4);for(i=0;i<N;i++)if(rc[i]!=i){int r=rc[i];don[cnt[r]+fil[r]++]=i;}free(fil);}
    int sp=0;for(i=0;i<N;i++)if(rc[i]==i)st[sp++]=i;for(int q=0;q<sp;q++){int r=st[q];for(k=cnt[r];k<cnt[r+1];k++)st[sp++]=don[k];}   /* base level first, breadth first */
    for(int q=sp-1;q>=0;q--){i=st[q];if(rc[i]!=i)A[rc[i]]+=A[i];}
    for(int q=0;q<sp;q++){i=st[q];if(U[i]<=0){h[i]=0;continue;}if(rc[i]==i){h[i]+=U[i]*dt*.5f;continue;}
      float f=Kf[i]*dt*powf(A[i],.46f)/ds[i],hn=(h[i]+U[i]*dt+f*h[rc[i]])/(1+f),lim=h[rc[i]]+Sm[i]*ds[i];h[i]=hn>lim?lim:hn;}
    if(n%2==0){float q=.06f;for(i=0;i<N;i++){int x=i%NX,y=i/NX;ds[i]=(x==0||y==0||x==NX-1||y==NY-1||U[i]<=0)?0:q*(h[i-1]+h[i+1]+h[i-NX]+h[i+NX]-4*h[i]);}for(i=0;i<N;i++)h[i]+=ds[i];}}
  free(rc);free(st);free(cnt);free(don);free(A);free(ds);}
static void fields(float*U,float*K,float*S,int NX,int NY,float cell){float dep=NY*cell/1000;for(int j=0;j<NY;j++)for(int i=0;i<NX;i++){float x=(i-NX*.5f)*cell/1000,y=j*cell/1000;
    float shore=.7f*fbm(x*.42f+11,.3f,4)+.35f,up=ss(shore,shore+2.6f,y)*ss(dep,dep-2.2f,y);
    float a=.55f+1.1f*(fbm(x*.21f+5,y*.21f+3,3)+.35f);if(a<.25f)a=.25f;
    a*=.62f+.6f*ss(.5f,3.6f,fabsf(x+.35f));                 /* lower in the middle: room for the sky */
    U[j*NX+i]=y<shore?0:1.15e-3f*(.12f+.88f*up)*a;
    K[j*NX+i]=KK*expf(.55f*fbm(x*1.1f+50,y*1.1f+20,4)*2);
    S[j*NX+i]=SMX*(.95f+.55f*(fbm(x*1.7f+90,y*1.7f+60,4)+.3f));}}
int main(int c,char**v){int NX=atoi(v[2]),NY=atoi(v[3]);float cell=atof(v[4]);seedp(atoi(v[5]));int it=atoi(v[6]);if(c>7)KK=atof(v[7]);if(c>8)SMX=atof(v[8]);
  int lv=2;float*h=NULL;int px=0,py=0;
  for(int l=lv;l>=0;l--){int nx=NX>>l,ny=NY>>l;float ce=cell*(1<<l);float*H=malloc(4L*nx*ny),*U=malloc(4L*nx*ny),*K=malloc(4L*nx*ny),*S=malloc(4L*nx*ny);fields(U,K,S,nx,ny,ce);
    for(int j=0;j<ny;j++)for(int i=0;i<nx;i++){float z;if(!h)z=U[j*nx+i]>0?rnd()*8+30*fbm(i*ce/900,j*ce/900,3)+20:0;else{float x=i*.5f,y=j*.5f;int X=(int)x,Y=(int)y;if(X>px-2)X=px-2;if(Y>py-2)Y=py-2;float fx=x-X,fy=y-Y;float*p=&h[Y*px+X];z=(p[0]*(1-fx)+p[1]*fx)*(1-fy)+(p[px]*(1-fx)+p[px+1]*fx)*fy+(U[j*nx+i]>0?rnd()*1.5f:0);}H[j*nx+i]=z<0?0:z;}
    free(h);h=H;px=nx;py=ny;FL=l==2?2:l==1?4:6;evolve(h,U,K,S,nx,ny,ce,l==lv?it:l==1?it/4:it/9,2.5e4f);free(U);free(K);free(S);}
  /* rock faces are never smooth planes: a few metres of roughness, more where it is steep */
  for(int j=1;j<NY-1;j++)for(int i=1;i<NX-1;i++){float*p=&h[j*NX+i];if(p[0]<=0)continue;float x=i*cell/1000,y=j*cell/1000;p[0]+=(7*fbm(x*7,y*7,4)+2.2f*fbm(x*31,y*31,3))*ss(0,60,p[0]);}
  float mx=0;for(int i=0;i<NX*NY;i++)if(h[i]>mx)mx=h[i];FILE*f=fopen(v[1],"wb");fwrite(h,4,(long)NX*NY,f);fclose(f);printf("max %.0f m\n",mx);return 0;}
