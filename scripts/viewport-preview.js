import { createServer, request } from 'node:http';
const port=Number(process.env.VIEWPORT_PORT || 4322);
const target=Number(process.env.LDR_TEST_PORT || 4321);
createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if (url.pathname==='/') {
    const requested=url.searchParams.get('page');
    const page=['recordes','metas'].includes(requested)?'/'+requested:'/preview';
    const width=url.searchParams.get('width')==='375'?375:1440;
    const height=width===375?(url.searchParams.get('height')==='680'?680:812):900;
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    return res.end(`<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;padding:0;background:#211c19;width:${width}px;height:${height}px;overflow:hidden}
      iframe{display:block;border:0;width:${width}px;height:${height}px}
      </style></head><body><iframe title="Prévia responsiva" src="${page}"></iframe></body></html>`);
  }
  const upstream=request({hostname:'127.0.0.1',port:target,path:req.url,method:req.method,headers:req.headers},r=>{
    res.writeHead(r.statusCode,r.headers);r.pipe(res);
  });
  upstream.on('error',()=>{res.writeHead(502);res.end();});
  req.pipe(upstream);
}).listen(port,'127.0.0.1',()=>console.log('Prévia responsiva na porta '+port));
