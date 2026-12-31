const zh = {
  confirmProfile:"确认款型", fixViews:"请先连接视角节点并解锁。", title:"设计核对", current:"核对当前图集", pending:"待核对", locked:"设计已锁定", lock:"锁定设计", unlock:"解锁修改",
  category:"品类", sleeve:"袖型", dress:"连衣裙", top:"上衣", shirt:"衬衫", skirt:"半裙", pants:"裤装", outerwear:"外套",
  jumpsuit:"连体裤", none:"无袖", regular:"常规袖", puff:"泡泡袖", flare:"喇叭袖", profile:"核对品类与袖型",
  size:"关键尺寸", visual:"视觉依据", all:"全部", list:"清单", history:"修订记录", confirm:"确认本项", defer:"待样衣核对",
  reopen:"退回", missing:"待补", occluded:"看不清", suggested:"待确认", stale:"变更待核", confirmed:"已确认", deferred:"待样衣",
  updated:"更新", unlocked:"已解锁", evidence:"补图", source:"依据", designer:"设计师指定", uploaded:"补充照片", generated:"生成候选",
  generatedPick:"设计师选定生成候选", note:"补充说明或退回原因", why:"请填写退回原因", choose:"写下设计要求", views:"查看视角", fabric:"选面料",
  details:"选工艺", volume:"调量感", export:"保存设计文件", invalid:"请检查数值或图片。正背面需要不同的图片。", empty:"还没有修订",
  next:"下一项", diagram:"部位示意", photo:"原图", accepted:"已核对", wait:"待确认项会保留在草稿中", saved:"设计锁定只记录设计师的选择",
  change:"上次确认", remove:"移除补图", noSleeve:"下装", open:"核对", back:"返回清单", item:"项目",
};
const en: typeof zh = {
  confirmProfile:"Confirm style", fixViews:"Connect and unlock the views node first.", title:"Design review", current:"Review current set", pending:"To review", locked:"Design locked", lock:"Lock design", unlock:"Unlock",
  category:"Category", sleeve:"Sleeve", dress:"Dress", top:"Top", shirt:"Shirt", skirt:"Skirt", pants:"Trousers", outerwear:"Outerwear",
  jumpsuit:"Jumpsuit", none:"Sleeveless", regular:"Regular", puff:"Puff", flare:"Flared sleeve", profile:"Check category and sleeve",
  size:"Measurements", visual:"Visual evidence", all:"All", list:"List", history:"Revisions", confirm:"Confirm", defer:"Check on sample",
  reopen:"Return", missing:"Missing", occluded:"Obscured", suggested:"Suggested", stale:"Changed", confirmed:"Confirmed", deferred:"On sample",
  updated:"Updated", unlocked:"Unlocked", evidence:"Add photo", source:"Source", designer:"Designer", uploaded:"Added photo", generated:"Generated option",
  generatedPick:"Designer selected a generated option", note:"Note or reason for return", why:"Add a reason for return", choose:"Describe the design", views:"Views", fabric:"Fabric",
  details:"Details", volume:"Volume", export:"Save design file", invalid:"Check the value or image. Front and back must differ.", empty:"No revisions yet",
  next:"Next", diagram:"Placement", photo:"Original", accepted:"Confirmed", wait:"Open questions stay in the draft", saved:"Locking records the design choices only",
  change:"Previous choice", remove:"Remove image", noSleeve:"Bottoms", open:"Review", back:"Back to list", item:"Item",
};
export const intentCopy = (locale: string) => locale === "en" ? en : zh;
