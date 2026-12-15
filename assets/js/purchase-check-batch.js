/**
 * Batch startup prize checks by lottery issue. A single verified draw response
 * is reused for every purchase record for that issue.
 */
export function groupPendingPurchaseRecords(records, lottery) {
  if (!Array.isArray(records)) return [];
  const groups = new Map();
  for (const record of records) {
    if (record?.lottery !== lottery || !["待开奖", "待核奖"].includes(record.status)) continue;
    const issue = String(record.issue ?? "").trim();
    if (!issue) continue;
    if (!groups.has(issue)) groups.set(issue, []);
    groups.get(issue).push(record.id);
  }
  return [...groups.entries()].map(([issue, recordIds]) => ({ issue, recordIds }));
}

/**
 * Check each pending issue once, then apply that verified draw to all records
 * attached to it. A failed issue does not prevent other issues from checking.
 */
export async function checkPendingPurchaseRecords(records, lottery, fetchDraw, checkRecord, onError = () => {}) {
  const groups = groupPendingPurchaseRecords(records, lottery);
  const result = { issuesChecked: 0, recordsChecked: 0, failedIssues: 0 };
  for (const group of groups) {
    try {
      const draw = await fetchDraw(lottery, group.issue);
      for (const recordId of group.recordIds) {
        await checkRecord(recordId, draw);
        result.recordsChecked += 1;
      }
      result.issuesChecked += 1;
    } catch (error) {
      result.failedIssues += 1;
      onError({ issue: group.issue, recordIds: group.recordIds, error });
    }
  }
  return result;
}
