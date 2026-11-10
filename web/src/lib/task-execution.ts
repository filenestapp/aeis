import type { GrowthTask } from "./growth-contract";

export function learningRequestForTask(task: Pick<GrowthTask, "id" | "taskType" | "metadata">) {
  const code=task.metadata?.code;
  let subject="";
  let sessionType="";
  if(code==="growth.diagnostic.math") {subject="mathematics";sessionType="diagnostic";}
  if(code==="growth.diagnostic.english") {subject="english";sessionType="diagnostic";}
  if(code==="growth.practice.math") {subject="mathematics";sessionType="practice";}
  if(code==="growth.reassessment.math") {subject="mathematics";sessionType="reassessment";}
  if(!subject || sessionType!==task.taskType) return undefined;
  return {subject,sessionType,taskId:task.id,knowledgeNodeKey:typeof task.metadata.nodeKey==="string"?task.metadata.nodeKey:undefined,limit:sessionType==="diagnostic"?3:1};
}
