// The preview and the Node folder writer use the same document content.
function templateDocuments(t,name,when=new Date()){
  const date=when.toLocaleDateString('zh-CN')
  const markdown=lines=>lines.join('\n\n')+'\n'
  const guide=t.guide.replace(/\{\{(目标|日期)\}\}/g,(_,key)=>key==='目标'?name:date)
  return [
    {file:'目标.md',text:markdown(['# '+name,'类型：'+t.name+' · '+date,'## 工作说明',
      '请先阅读 [任务指南]('+t.doc+')。','## 完成条件','- [ ] 核对目标与交付要求\n- [ ] 最终文件已整理到成果目录'])},
    {file:t.doc,text:markdown(['# '+name+' · '+t.name,guide,...t.sections.map(s=>'## '+s+'\n\n- 待补充')])}
  ]
}
if(typeof module!=='undefined')module.exports={templateDocuments}
