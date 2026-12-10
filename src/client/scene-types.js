// @ts-check
// Scene contract shared by rendering and client features.
/** @typedef {import('../shared/world.js').World} World */
/** @typedef {import('../shared/visibility.js').Visibility} Visibility */
/** @typedef {import('../shared/chat.js').TextSize} TextSize */
/** @typedef {{world:World,localId:string,menu:boolean,menuPage:string,uiScale:number,zoom:number,viewZ:number,viewMode:"entity"|"master",inputMode:string,hudUntil:number,touchGesture:boolean,visibility:Visibility,camera:{x:number,y:number},aim:{x:number,y:number},tileAim?:import("../shared/world.js").Tile|null,tileAimMarker?:boolean,renderOffset:{x:number,y:number,z:number},presentation:ReturnType<typeof import('./presentation.js').createPresentation>,chatFeed:import('../shared/chat.js').DisplayChatRecord[],textSize:TextSize,chatOpen:boolean,chatDraft:string,status:string,notice?:{text:string,until:number},ui?:{layout:import('./ui-types.js').UiLayout,state:import('./ui-types.js').DrawState},mining?:{id:string,x:number,y:number,z:number,startTick?:number,progress:number}[],heldFeed?:string,showHitboxes?:boolean,swordAim?:{octant:number,startTick:number|null,preview:boolean}|null,swings?:import('../shared/melee.js').Swing[],inventoryFeed?:import('../shared/items.js').Stack[],items?:import('../shared/items.js').DroppedEntry[],pickupCells?:import('./pickup-grid.js').GridCell[],layout?:"room"|"test",movementInput?:{x:number,y:number},actionGesture?:import('../shared/single-plane.js').ActionGesture,cancelAction?:()=>void}} Scene */

export {};
