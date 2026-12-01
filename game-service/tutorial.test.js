const test=require('node:test');
const assert=require('node:assert/strict');
const tutorial=require('./tutorial');

const user={id:7,account:'新玩家'};
function payload(progress,scene,action){
  const team=progress.room.teams.A;
  if(action==='move')return {cardId:team.hand.find(card=>card.move===scene.route.length).id,route:scene.route};
  if(action==='reserve-member')return {memberId:user.id};
  if(action==='use-card')return {cardId:team.hand.find(card=>card.sourceId==='card27').id};
  if(action==='misfortune-target')return {target:'B'};
  return {};
}

test('player can finish every tutorial scene with the live rules',()=>{
  const progress=tutorial.create(user);
  const start=tutorial.publicState(progress);
  assert.equal(start.tutorial.scene,1);
  assert.equal(start.canAct,true);
  assert.equal(start.teams.A.treasureChoices.length,3);
  tutorial.apply(progress,'choose-treasure',{id:'prototype'});
  assert.equal(progress.room.teams.A.score,1);
  for(const [index,scene] of tutorial.scenes.entries()){
    for(const action of scene.steps)tutorial.apply(progress,action,payload(progress,scene,action));
    const record=progress.room.records.at(-1);
    assert.equal(record.node,scene.route.at(-1));
    if(index===1)assert.equal(record.moneyDelta,60);
    if(index===2)assert.equal(record.moneyEffects.at(-1).amount,-20);
    if(index===3)assert.equal(record.event.name,'社团赞助');
    if(index===4)assert.equal(record.selectedMisfortune.name,'风沙入眼');
    if(index===5)assert.equal(record.houseAction.house,'Arcaea');
    if(index===6)assert.equal(record.houseAction.house,'Phigros');
    if(index===7)assert.equal(record.houseAction.house,'范式起源');
  }
  assert.equal(progress.completed,true);
  assert.equal(progress.room.teams.A.round,tutorial.scenes.length+1);
  assert.equal(tutorial.publicState(progress).tutorial.completed,true);
  assert.throws(()=>tutorial.apply(progress,'move',{}),/教程已完成/);
});

test('wrong action and route leave tutorial progress untouched',()=>{
  const progress=tutorial.create(user);
  assert.throws(()=>tutorial.apply(progress,'move',payload(progress,tutorial.scenes[0],'move')),/选择宝物/);
  assert.throws(()=>tutorial.apply(progress,'choose-treasure',{id:'invalid'}),/宝物选项无效/);
  tutorial.apply(progress,'choose-treasure',{id:'prototype'});
  assert.throws(()=>tutorial.apply(progress,'choose-treasure',{id:'prototype'}),/手牌/);
  assert.throws(()=>tutorial.apply(progress,'end-turn',{}),/手牌/);
  assert.equal(progress.step,0);
  assert.throws(()=>tutorial.apply(progress,'move',{cardId:progress.room.teams.A.hand[0].id,route:['R2']}),/提示路线/);
  assert.equal(progress.room.records.length,0);
  assert.equal(progress.step,0);
});

test('saved progress can resume and a new run starts from scene one',()=>{
  const progress=tutorial.create(user);
  tutorial.apply(progress,'choose-treasure',{id:'prototype'});
  tutorial.apply(progress,'move',payload(progress,tutorial.scenes[0],'move'));
  const saved=JSON.parse(JSON.stringify(progress));
  saved.room.teams.A.treasure=null;
  saved.room.teams.A.treasureChoices=['prototype','slow_misfortune','archaeology'];
  assert.equal(tutorial.publicState(saved).teams.A.treasure,'none');
  tutorial.apply(saved,'reserve-member',{memberId:user.id});
  assert.equal(saved.step,2);
  assert.equal(tutorial.create(user).step,0);
});

for(const id of ['slow_misfortune','archaeology','dig','riot']){
  test(`player can finish the tutorial with ${id}`,()=>{
    const progress=tutorial.create(user);
    const team=progress.room.teams.A;
    if(!team.treasureChoices.includes(id))team.treasureChoices[0]=id;
    tutorial.apply(progress,'choose-treasure',{id});
    const treasureActions=[];
    while(!progress.completed){
      const scene=tutorial.scenes[progress.scene];
      const action=scene.steps[progress.step];
      if(team.pendingTreasureDig){
        treasureActions.push('treasure-dig');
        tutorial.apply(progress,'treasure-dig',{cardIds:[]});
      }else if(team.pendingTreasureReroll){
        treasureActions.push('treasure-reroll');
        tutorial.apply(progress,'treasure-reroll',{again:true});
      }else if(action==='misfortune-target'&&progress.room.pendingMisfortuneChoice?.target==='A'){
        treasureActions.push('misfortune-pick');
        tutorial.apply(progress,'misfortune-pick',{index:0});
      }else tutorial.apply(progress,action,payload(progress,scene,action));
    }
    const expected={slow_misfortune:[],archaeology:['treasure-reroll'],dig:['treasure-dig','treasure-dig'],riot:['misfortune-pick']};
    assert.deepEqual(treasureActions,expected[id]);
    if(id==='slow_misfortune')assert.equal(team.treasureCharges,1);
  });
}
