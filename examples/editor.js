var svg = d3.select("#pmap").append("svg")
	.attr("id","pmapsvg")
	.attr("width","100%")
	.attr("height","100%")
	.attr("viewBox","-160 -100 320 200")
	.attr("preserveAspectRatio", "xMidYMid meet")	
	
var planarmap = CMap.PlanarMap();
var layoutupdater = CMap.LayoutUpdater()
	.registerAll(planarmap);

planarmap.singleEdgeMap();	
	
var view = CMap.View(planarmap,svg).zoom().nodeLabelOffset([0,1.1]);
view.nodeText(function(node){
	return node.attr.id ;
}).updateLayers();

var force = CMap.force(planarmap)
	.centerPull({pull: true, center: new Vec2(0,0), coupling: 0.1})
	.stretchForce(true)
	.on("tick",function(){ 
		layoutupdater.attemptStretch(planarmap);
		keepSliceUpright();
		view.updatePositions();
	})
	.resume();
layoutupdater.onChange(function(){
	updateDepthScaling();
	force.resume();
});

// Option of the force layout: the natural length of an edge decreases with
// its distance to the outer face, as (1 + distance)^(-depthExponent), where
// the distance is counted in faces. With exponent 0 all edges are alike.
var depthExponent = 0;
function updateDepthScaling()
{
	if( depthExponent == 0 )
	{
		planarmap.edges().forEach(function(e){
			if( e.layout ) delete e.layout.lengthFactor;
		});
		return;
	}
	var label = "depth";
	CMap.dualGraphDistance(planarmap,planarmap.outerface(),label);
	planarmap.edges().forEach(function(e){
		if( e.layout )
		{
			var depth = Math.min(e.left.attr[label],e.right.attr[label]);
			e.layout.lengthFactor = Math.pow(1+Math.max(depth,0),-depthExponent);
		}
	});
}
function depthScaling(x)
{
	if( !arguments.length ) return depthExponent;
	depthExponent = x;
	updateDepthScaling();
	force.resume();
}

// The slice currently in the map, if any: its base is the edge with class
// "slicebase" and its apex the node with class "sliceapex". These classes
// are set when a slice is marked, opened or generated, and are saved with
// the map. Returns null unless there is exactly one of each.
function findSlice()
{
	var bases = planarmap.edges().array().filter(function(e){
		return e.class["slicebase"];
	});
	var apices = planarmap.nodes().array().filter(function(n){
		return n.class["sliceapex"];
	});
	if( bases.length != 1 || apices.length != 1 )
	{
		return null;
	}
	return {base: bases[0], apex: apices[0]};
}

// Option of the force layout: keep the slice upright, apex above the middle
// of the base, by rotating the whole drawing around the origin.
var sliceUpright = true;
function keepSliceUpright()
{
	var slice = sliceUpright ? findSlice() : null;
	if( slice === null )
	{
		return;
	}
	var up = slice.apex.pos.minus(
		slice.base.start.pos.plus(slice.base.end.pos).mult(0.5));
	if( up.normSq() < 1e-12 )
	{
		return;
	}
	var angle = Math.PI/2 - Math.atan2(up.y,up.x);
	if( Math.abs(Math.sin(angle/2)) > 0.001 )
	{
		CMap.forEachVertex(planarmap,function(v){
			v.pos.rotate(angle);
		});
	}
}
function sliceUprightOption(x)
{
	if( !arguments.length ) return sliceUpright;
	sliceUpright = x;
	keepSliceUpright();
	view.updatePositions();
}

// Close the slice currently in the map, which must have its own face as
// outer face: its two boundaries are glued edge by edge starting from the
// apex, and finally the copy of the base is removed. This undoes Shift+T.
function closeSlice()
{
	var slice = findSlice();
	function orientedBase()
	{
		return slice.base.getOriented(slice.base.left != planarmap.outerface());
	}
	if( slice === null || orientedBase().left() != planarmap.outerface() )
	{
		return;
	}
	addStateToUndoHistory();
	(function step(){
		var degree = planarmap.outerface().edges.length;
		view.clearSelection();
		if( degree <= 2 )
		{
			if( degree == 2 )
			{
				planarmap.removeEdge(orientedBase().next().edge);
			}
			view.updateLayers();
			view.updatePositions();
			return;
		}
		// Going around the outer face from the base: half of the other
		// edges lead to the tip of the cut, where the next two are glued.
		var before = orientedBase().next(degree/2);
		view.addToSelection(before);
		view.addToSelection(before.next());
		startGlueEdges();
		setTimeout(step,closeStepDelay);
	})();
}
// time between two gluings, in milliseconds (a gluing itself takes 600)
var closeStepDelay = 1000;

// To be called after each elementary step of a long construction: a few
// updates of the force layout, so that the next step finds some room.
var relaxSteps = 3;
function relaxAfterStep()
{
	force.relax(relaxSteps);
	layoutupdater.attemptStretch(planarmap);
	view.updateLayers();
	view.updatePositions();
}

// Replace the current map by a random planar map with numEdges edges, built
// in three visible stages: a uniform random plane tree with uniform random
// labels, the pointed quadrangulation that the inverse Schaeffer bijection
// associates with it, and the map of which it is the quadrangulation
// (Tutte's bijection). The result is a uniform random pointed planar map.
// Each node is labelled by its distance to the pointed vertex (label 0) in
// the quadrangulation. Each stage starts when the previous one is finished,
// and the layout relaxes after every elementary step.
function generateRandomMap(numEdges)
{
	var label = "quadDistance";
	planarmap.singleEdgeMap();
	CMap.growRandomTree(planarmap,
		planarmap.edges().array()[0].getOriented(),numEdges,true)
	.runAsync(relaxAfterStep,function(){
		CMap.randomTreeLabeling(planarmap,label);
		view.nodeText(function(node){
			return node.attr[label];
		});
		view.updateLayers(true);
		view.updatePositions();
		CMap.inverseSchaefferBijection(planarmap,label)
		.runAsync(relaxAfterStep,function(){
			CMap.dequadrangulation(planarmap,label)
			.runAsync(relaxAfterStep,function(){
				view.updateLayers(true);
				view.updatePositions();
				force.resume();
			});
		});
	});
}

// The tree of faces shown in the panel, and whether it must stay tight
var currentSliceTree = null, currentSliceTight = false;
// Replace the current map by the slice described by a tree of faces (see
// src/profiles.js): the profiles are shown in the panel, the faces are
// glued accordingly, and the slice is drawn edge by edge. The nodes are
// labelled by their distance to the apex.
function drawSliceTree(tree)
{
	currentSliceTree = tree;
	treeLayer = null;
	var slice = CMap.sliceFromProfiles(tree);
	var drawing = CMap.drawAbstractMap(planarmap,slice);
	showProfiles(tree);
	drawing.runAsync(relaxAfterStep,function(){
		drawing.orientedEdge[slice.base].edge.class["slicebase"] = true;
		slice.blue.forEach(function(d){
			drawing.orientedEdge[d].edge.class["blueboundary"] = true;
		});
		slice.red.forEach(function(d){
			drawing.orientedEdge[d].edge.class["redboundary"] = true;
		});
		var apex = drawing.node[slice.apex];
		apex.class["sliceapex"] = true;
		var label = "distancefromsliceapex";
		CMap.graphDistance(planarmap,apex,label);
		view.nodeText(function(node){
			return node.attr[label];
		});
		tree.faces.forEach(function(f,i){
			var face = drawing.orientedEdge[slice.firstDart[i]].left();
			face.attr.style = face.attr.style || {};
			face.attr.style.fill = profileColour(i);
			face.attr.profilefill = true;
		});
		buildTreeLayer(tree,slice,drawing);
		// the edge of the map which is the side of a face at a given step
		tree.sideEdge = function(f,step){
			return drawing.orientedEdge[
				slice.firstDart[f] + 2*tree.faces[f].m - step - 1].edge;
		};
		view.updateLayers(true);
		view.updatePositions();
		force.resume();
	});
}

// Layer drawn over the map: the decorated tree of the slice that has just
// been generated, with the conventions of the figures of the article. The
// edges of the tree are orange; a half-edge of an arrow tree carries one
// chevron per arrow, pointing away from its vertex. Each face has a vertex,
// a circle with its half-degree, around which its 2m half-edges leave at
// regular angles, in the order of the sides of the face: the root and the
// steps that carry a slice in orange, the twigs in dark red, the leaflets
// (empty slices) as short blue lines. The squares on the edges are all
// alike (the way into a face and the ways out of it are of the same
// nature), the one of the base being larger.
// The vertex of a face is placed at the point of the face which is furthest
// from its boundary, among the centres of the triangles of a triangulation.
// treeLayer is dropped as soon as the map changes.
var treeLayer = null, showTreeLayer = true;
function buildTreeLayer(tree,slice,drawing)
{
	var b = tree.b || 0;
	var layer = {faces: [], primals: [], squares: [],
		numEdges: planarmap.numEdges()};
	function fromNode(d,v)
	{
		return drawing.orientedEdge[slice.org[d] == v ? d : slice.twin[d]];
	}
	function faceItems(f)
	{
		var face = tree.faces[f], first = slice.firstDart[f];
		var entry = {face: drawing.orientedEdge[first].left(), m: face.m,
			sides: [], pos: null};
		layer.faces.push(entry);
		for(var k=0;k<2*face.m;k++)
		{
			var step = 2*face.m-k-1, oe = drawing.orientedEdge[first+k];
			var letter = k == 0 ? "root" : face.m == b ? "e" : face.word[step];
			entry.sides.push({kind: letter, oe: oe});
			if( letter == "d" )
			{
				layer.squares.push({oe: oe, kind: "twig"});
				layer.primals.push({oe: oe, arrows: 0, twig: true});
			} else if( letter == "a" )
			{
				var child = face.children[step];
				var direct = typeof child == "number" || "angle" in child;
				layer.squares.push({oe: oe, kind: direct ? "plain" : "regular"});
				sliceItems(child);
			}
		}
	}
	function sliceItems(node)
	{
		if( typeof node == "number" || "angle" in node )
		{
			faceItems(typeof node == "number" ? node : node.angle);
			return;
		}
		layer.primals.push({arrows: b-node.comp,
			oe: fromNode(node.edgeDart,node.primal)});
		node.parts.forEach(function(part,i){
			var isFace = typeof part == "number", isAngle = !isFace && "angle" in part;
			var d = isFace ? slice.firstDart[part] :
				isAngle ? slice.firstDart[part.angle] : part.edgeDart;
			layer.primals.push({arrows: node.sizes[i], oe: fromNode(d,node.primal)});
			layer.squares.push({oe: drawing.orientedEdge[d],
				kind: isFace ? "regular" : isAngle ? "special" : "bioriented"});
			sliceItems(part);
		});
	}
	layer.squares.push({oe: drawing.orientedEdge[slice.base], kind: "root"});
	sliceItems(tree.root);
	treeLayer = layer;
}
// First half of an oriented edge as drawn: its points from the origin to
// the middle, the middle, the unit direction there and the total length.
function halfEdge(oe)
{
	var pts = CMap.getVerticesOnEdge(oe,true,true)
		.map(function(v){ return v.pos; });
	var length = 0;
	for(var i=1;i<pts.length;i++) length += pts[i].distance(pts[i-1]);
	var half = [pts[0]], togo = length/2, dir = new Vec2(1,0);
	for(var i=1;i<pts.length && togo > 0;i++)
	{
		var seg = pts[i].distance(pts[i-1]);
		if( seg > 0 ) dir = pts[i].minus(pts[i-1]).mult(1/seg);
		half.push(seg <= togo ? pts[i] : pts[i-1].plus(dir.copy().mult(togo)));
		togo -= seg;
	}
	return {points: half, middle: half[half.length-1], dir: dir, length: length};
}
// Place the vertex of a face of the layer and route its half-edges: its
// position, the room around it, the angle of its first half-edge and, for
// each side which is reached, a list of points from the vertex to the
// middle of the side. A route first leaves in its regular direction, then
// follows the triangles of a triangulation of the face (through the middles
// of the diagonals it crosses), so that it stays inside the face.
function placeFaceVertex(entry)
{
	// polygon of the face, side after side, and where each side starts
	var coor = [], firstIndex = [];
	entry.sides.forEach(function(side){
		firstIndex.push(coor.length);
		CMap.getVerticesOnEdge(side.oe,true,false).forEach(function(v){
			coor.push(v.pos);
		});
	});
	var size = coor.length;
	function clearance(p)
	{
		var min = Infinity;
		for(var i=0;i<size;i++)
		{
			var a = coor[i], c = coor[(i+1)%size];
			if( a != c )
			{
				min = Math.min(min,CMap.pointSegmentDistance(p,[a,c]));
			}
		}
		return min;
	}
	var triangulation = CMap.triangulatePolygonFull(coor);
	var triangles = triangulation.triangles;
	function centre(t)
	{
		return coor[t[0]].plus(coor[t[1]]).plus(coor[t[2]]).mult(1/3);
	}
	var best = null, bestClearance = -1, home = -1;
	triangles.forEach(function(t,ti){
		var p = centre(t), c = clearance(p);
		if( c > bestClearance )
		{
			best = p;
			bestClearance = c;
			home = ti;
		}
	});
	if( best === null )
	{
		best = new Vec2(0,0);
		coor.forEach(function(p){ best.addVec(p); });
		best.mult(1/size);
		bestClearance = clearance(best);
	}
	// move smoothly from the previous position while that stays in the
	// same triangle
	if( entry.pos !== null && home >= 0 )
	{
		var q = entry.pos.plus(best.minus(entry.pos).mult(0.25));
		var t = triangles[home];
		function side(a,c){ return (c.x-a.x)*(q.y-a.y) - (c.y-a.y)*(q.x-a.x); }
		var s0 = side(coor[t[0]],coor[t[1]]), s1 = side(coor[t[1]],coor[t[2]]),
			s2 = side(coor[t[2]],coor[t[0]]);
		if( (s0 >= 0 && s1 >= 0 && s2 >= 0) || (s0 <= 0 && s1 <= 0 && s2 <= 0) )
		{
			best = q;
			bestClearance = clearance(q);
		}
	}
	entry.pos = best;
	entry.clearance = bestClearance;
	entry.reach = Math.max(0.12,Math.min(0.45,0.6*bestClearance));
	var n = entry.sides.length;
	entry.sides.forEach(function(side){
		side.half = halfEdge(side.oe);
	});
	if( !entry.angles )
	{
		// start from regular angles, turned so as to face the sides as
		// well as possible
		var sumSin = 0, sumCos = 0;
		entry.sides.forEach(function(side,k){
			var to = side.half.middle.minus(best);
			var delta = Math.atan2(to.y,to.x) - 2*Math.PI*k/n;
			sumSin += Math.sin(delta);
			sumCos += Math.cos(delta);
		});
		entry.angles = entry.sides.map(function(side,k){
			return Math.atan2(sumSin,sumCos) + 2*Math.PI*k/n;
		});
	}
	// triangles on each side of each diagonal, and behind each boundary edge
	var across = {};
	function key(i,j){ return i < j ? i + "," + j : j + "," + i; }
	triangles.forEach(function(t,ti){
		for(var k=0;k<3;k++)
		{
			var name = key(t[k],t[(k+1)%3]);
			(across[name] = across[name] || []).push(ti);
		}
	});
	// breadth-first search in the triangulation from the triangle of the vertex
	var parent = {}, via = {}, queue = [];
	if( home >= 0 && triangulation.complete )
	{
		parent[home] = -1;
		queue.push(home);
	}
	for(var i=0;i<queue.length;i++)
	{
		var t = triangles[queue[i]];
		for(var e=0;e<3;e++)
		{
			var pair = [t[e],t[(e+1)%3]];
			(across[key(pair[0],pair[1])] || []).forEach(function(tj){
				if( !(tj in parent) )
				{
					parent[tj] = queue[i];
					via[tj] = pair;
					queue.push(tj);
				}
			});
		}
	}
	// Diagonals crossed by the route to each side. The routes that cross a
	// same diagonal all go to the part of the boundary beyond it: they are
	// spread along the diagonal in the order of their sides, so that two
	// routes never follow the same path nor cross.
	var crossings = {};
	entry.sides.forEach(function(side,k){
		side.crossed = [];
		if( side.kind == "e" )
		{
			return;
		}
		// boundary segment of the polygon which contains the middle
		var index = firstIndex[k] + side.half.points.length - 2;
		var target = (across[key(index,(index+1)%size)] || [])[0];
		for(var ti=target;ti in parent && parent[ti] >= 0;ti=parent[ti])
		{
			var low = Math.min(via[ti][0],via[ti][1]),
				high = Math.max(via[ti][0],via[ti][1]);
			var name = low + "," + high;
			// rank along the boundary, from the end of the diagonal where
			// the part beyond it starts
			var inside = index >= low && index < high;
			var crossing = {from: inside ? low : high, to: inside ? high : low,
				rank: inside ? index - low : (index - high + size) % size,
				point: null};
			(crossings[name] = crossings[name] || []).push(crossing);
			side.crossed.unshift(crossing);
		}
	});
	for(var name in crossings)
	{
		var list = crossings[name];
		list.sort(function(x,y){ return x.rank - y.rank; });
		list.forEach(function(crossing,r){
			crossing.point = coor[crossing.from].plus(
				coor[crossing.to].minus(coor[crossing.from])
				.mult((r+1)/(list.length+1)));
		});
	}
	// A small system of springs for the angles at which the half-edges
	// leave the vertex: each one is pulled towards the direction of the
	// first point of its route (the leaflets have none), neighbours are
	// pushed towards equal spacing, and the order around the vertex is
	// kept, with a minimal gap between two neighbours.
	var angles = entry.angles, minGap = 0.45*2*Math.PI/n;
	var wanted = entry.sides.map(function(side){
		if( side.kind == "e" )
		{
			return null;
		}
		var to = (side.crossed.length > 0 ? side.crossed[0].point :
			side.half.middle).minus(best);
		return Math.atan2(to.y,to.x);
	});
	for(var iteration=0;iteration<6 && n > 1;iteration++)
	{
		var moved = angles.map(function(angle,k){
			var next = k == n-1 ? angles[0] + 2*Math.PI : angles[k+1];
			var previous = k == 0 ? angles[n-1] - 2*Math.PI : angles[k-1];
			var force = 0.3*((next-angle) - (angle-previous));
			if( wanted[k] !== null )
			{
				var turn = wanted[k] - angle;
				turn -= 2*Math.PI*Math.round(turn/(2*Math.PI));
				force += 0.5*turn;
			}
			return angle + 0.3*force;
		});
		for(var k=1;k<n;k++)
		{
			moved[k] = Math.max(moved[k],moved[k-1] + minGap);
		}
		moved[n-1] = Math.min(moved[n-1],moved[0] + 2*Math.PI - minGap);
		for(var k=n-2;k>=1;k--)
		{
			moved[k] = Math.min(moved[k],moved[k+1] - minGap);
		}
		angles = moved;
	}
	entry.angles = angles;
	entry.sides.forEach(function(side,k){
		side.out = new Vec2(Math.cos(angles[k]),Math.sin(angles[k]));
	});
	// The route of a side is resampled to a fixed number of points, which
	// follow their new places progressively: a change in the triangulation
	// then bends the route instead of making it jump.
	var samples = 14;
	entry.sides.forEach(function(side){
		if( side.kind == "e" )
		{
			return;
		}
		var route = [best,best.plus(side.out.copy().mult(entry.reach))]
			.concat(side.crossed.map(function(c){ return c.point; }),
				[side.half.middle]);
		var lengths = [0];
		for(var i=1;i<route.length;i++)
		{
			lengths.push(lengths[i-1] + route[i].distance(route[i-1]));
		}
		var total = lengths[lengths.length-1] || 1, target = [], seg = 1;
		for(var s=0;s<samples;s++)
		{
			var at = total*s/(samples-1);
			while( seg < route.length-1 && lengths[seg] < at ) seg++;
			var span = lengths[seg] - lengths[seg-1];
			target.push(route[seg-1].plus(route[seg].minus(route[seg-1])
				.mult(span > 0 ? (at-lengths[seg-1])/span : 0)));
		}
		if( !side.route )
		{
			side.route = target;
		} else
		{
			side.route = side.route.map(function(p,s){
				var rate = s == 0 || s == samples-1 ? 1 : 0.35;
				return p.plus(target[s].minus(p).mult(rate));
			});
		}
	});
}
// A smooth curve through a list of points (Catmull-Rom), as an SVG path
function smoothPath(points,point)
{
	var d = "M" + point(points[0]);
	for(var i=0;i<points.length-1;i++)
	{
		var p0 = points[Math.max(i-1,0)], p1 = points[i], p2 = points[i+1],
			p3 = points[Math.min(i+2,points.length-1)];
		d += "C" + point(p1.plus(p2.minus(p0).mult(1/6)))
			+ " " + point(p2.minus(p3.minus(p1).mult(1/6)))
			+ " " + point(p2);
	}
	return d;
}
function updateTreeLayer()
{
	var layer = d3.select("#zoomgroup").select("g.treeLayer");
	if( layer.empty() )
	{
		// above the edges, below the nodes and their labels
		layer = d3.select("#zoomgroup").insert("g","g.nodeLayer")
			.attr("class","treeLayer");
	}
	if( treeLayer !== null && treeLayer.numEdges != planarmap.numEdges() )
	{
		treeLayer = null;
	}
	var active = treeLayer !== null && showTreeLayer;
	// the map itself is drawn in pale colours under the tree
	d3.select("#pmapsvg").classed("treeactive",active);
	var scale = 20; // screen units per map unit, as in CMap.View
	function point(p)
	{
		return (p.x*scale).toFixed(2) + "," + (-p.y*scale).toFixed(2);
	}
	function join(selector,tag,data)
	{
		var selection = layer.selectAll(selector).data(data);
		selection.enter().append(tag).attr("class",selector.split(".")[1]);
		selection.exit().remove();
		return selection;
	}
	if( active )
	{
		treeLayer.faces.forEach(placeFaceVertex);
	}
	// half-edges of the arrow trees and of the twigs, along the edges
	join("path.primal","path",active ? treeLayer.primals : [])
		.classed("twig",function(item){ return !!item.twig; })
		.attr("d",function(item){
			var h = halfEdge(item.oe);
			var d = "M" + h.points.map(point).join("L");
			for(var a=1;a<=item.arrows;a++)
			{
				var at = a*h.length/2/(item.arrows+1), q = h.points[0], dir = h.dir;
				for(var i=1;i<h.points.length;i++)
				{
					var seg = h.points[i].distance(h.points[i-1]);
					if( seg > 0 ) dir = h.points[i].minus(h.points[i-1]).mult(1/seg);
					if( seg >= at || i == h.points.length-1 )
					{
						q = h.points[i-1].plus(dir.copy().mult(at));
						break;
					}
					at -= seg;
				}
				var size = 0.1, back = q.minus(dir.copy().mult(size));
				var side = dir.copy().rotate90().mult(size);
				d += "M" + point(back.plus(side)) + "L" + point(q)
					+ "L" + point(back.minus(side));
			}
			return d;
		});
	// half-edges around the vertices of the faces
	var sides = [];
	if( active )
	{
		treeLayer.faces.forEach(function(entry){
			entry.sides.forEach(function(side,k){
				sides.push({entry: entry, side: side, k: k});
			});
		});
	}
	join("path.dual","path",sides)
		.classed("twig",function(item){ return item.side.kind == "d"; })
		.classed("leaflet",function(item){ return item.side.kind == "e"; })
		.attr("d",function(item){
			var entry = item.entry;
			if( item.side.kind == "e" )
			{
				return "M" + point(entry.pos) + "L" + point(entry.pos.plus(
					item.side.out.copy().mult(entry.reach)));
			}
			return smoothPath(item.side.route,point);
		});
	// squares on the edges
	join("rect.square","rect",active ? treeLayer.squares : [])
		.attr("class",function(item){ return "square " + item.kind; })
		.each(function(item){
			var size = (item.kind == "root" ? 0.2 : 0.12)*scale;
			var middle = halfEdge(item.oe).middle;
			d3.select(this).attr("width",size).attr("height",size)
				.attr("x",middle.x*scale - size/2)
				.attr("y",-middle.y*scale - size/2);
		});
	// vertices of the faces, with their half-degree
	var faces = active ? treeLayer.faces : [];
	join("circle.facevertex","circle",faces)
		.attr("r",0.17*scale)
		.attr("cx",function(entry){ return entry.pos.x*scale; })
		.attr("cy",function(entry){ return -entry.pos.y*scale; });
	join("text.facelabel","text",faces)
		.attr("x",function(entry){ return entry.pos.x*scale; })
		.attr("y",function(entry){ return -entry.pos.y*scale + 1.4; })
		.text(function(entry){ return entry.m; });
}
// Edges of the map to be highlighted: the two sides of a face that a click
// on a joint of its profile would exchange.
var swapHighlight = [];
function updateSwapHighlight()
{
	var layer = d3.select("#zoomgroup").select("g.swapLayer");
	if( layer.empty() )
	{
		layer = d3.select("#zoomgroup").insert("g","g.nodeLayer")
			.attr("class","swapLayer");
	}
	// forget edges that have left the map
	var current = planarmap.edges().array();
	var edges = swapHighlight.filter(function(e){
		return current.indexOf(e) >= 0;
	});
	var paths = layer.selectAll("path").data(edges);
	paths.enter().append("path");
	paths.exit().remove();
	paths.attr("d",function(e){
		return "M" + CMap.getVerticesOnEdge(e.getOriented(),true,true)
			.map(function(v){
				return (v.pos.x*20).toFixed(2) + "," + (-v.pos.y*20).toFixed(2);
			}).join("L");
	});
}
function treeLayerOption(x)
{
	if( !arguments.length ) return showTreeLayer;
	showTreeLayer = x;
	if( x && treeLayer !== null )
	{
		// start again from scratch: positions kept from before the layer
		// was hidden would be stale
		treeLayer.faces.forEach(function(entry){
			entry.pos = null;
			entry.angles = null;
			entry.sides.forEach(function(side){ side.route = null; });
		});
	}
	updateTreeLayer();
}
// the layer follows every update of the positions
(function(){
	var updatePositions = view.updatePositions;
	view.updatePositions = function(){
		var result = updatePositions.apply(view,arguments);
		updateTreeLayer();
		updateSwapHighlight();
		return result;
	};
})();

// Add a joint to each selected edge (or to the edge of each selected
// corner), in the middle of its longest segment, and bend the edge there
// towards the side which lowers the energy of the layout most without
// creating a crossing. The layout removes a joint again once the edge has
// straightened. Useful when an edge is stuck on the wrong side of another.
function bendEdges()
{
	var selection = view.getSelection();
	var edges = selection.edges.concat(
		selection.corners.map(function(c){ return c.edge; }));
	edges.forEach(function(edge){
		var points = CMap.getVerticesOnEdge(edge.getOriented(),true,true)
			.map(function(v){ return v.pos; });
		var longest = 1;
		for(var i=2;i<points.length;i++)
		{
			if( points[i].distance(points[i-1]) >
				points[longest].distance(points[longest-1]) ) longest = i;
		}
		var from = points[longest-1], to = points[longest];
		var middle = from.plus(to).mult(0.5);
		var normal = to.minus(from).rotate90().mult(0.2);
		var joint = new CMap.AuxiliaryVertex(middle.copy());
		edge.layout.vert.splice(longest-1,0,joint);
		var best = null, bestEnergy = Infinity;
		[1,-1].forEach(function(sign){
			joint.pos = middle.plus(normal.copy().mult(sign));
			if( !CMap.planarMapIsNonSimple(planarmap) )
			{
				var energy = force.energy(false);
				if( energy < bestEnergy )
				{
					bestEnergy = energy;
					best = joint.pos;
				}
			}
		});
		if( best === null )
		{
			edge.layout.vert.splice(longest-1,1); // no room on either side
		} else
		{
			joint.pos = best;
		}
	});
	view.updateLayers();
	view.updatePositions();
	force.resume();
}

// Forget the slice currently marked in the map: classes of its base, apex
// and boundaries, colours given to its faces, profiles and decorated tree.
function clearSliceMarks()
{
	planarmap.edges().forEach(function(e){
		["slicebase","blueboundary","redboundary"].forEach(function(c){
			if( e.class[c] ) e.class[c] = false;
		});
	});
	planarmap.nodes().forEach(function(n){
		if( n.class["sliceapex"] ) n.class["sliceapex"] = false;
	});
	planarmap.faces().forEach(function(f){
		if( f.attr.profilefill )
		{
			delete f.attr.profilefill;
			if( f.attr.style ) delete f.attr.style.fill;
		}
	});
	treeLayer = null;
	showProfiles(null);
}

// Colour of the i-th face of a tree of faces, in the map and in the panel
function profileColour(i)
{
	return "hsl(" + (i*137)%360 + ",70%,85%)";
}

// Show the proximity profiles of a tree of faces (see src/profiles.js) in
// a panel at the bottom of the page: one path per face, from proximity 0 at
// B to proximity 1 at C. A down step (trivial slice) is dashed, an up step
// with an empty slice is thin, and an up step carrying a slice is thick,
// in the colour of the face at the base of that slice.
function showProfiles(tree)
{
	var panel = d3.select("#profiles");
	if( panel.empty() )
	{
		panel = d3.select("body").append("div").attr("id","profiles");
	}
	panel.selectAll("*").remove();
	if( !tree )
	{
		return;
	}
	var dx = 14, dy = 10, margin = 6;
	// faces in depth-first order from the root
	var order = [];
	(function visit(node){
		CMap.sliceTreeLeaves(node).forEach(function(f){
			order.push(f);
			tree.faces[f].children.forEach(function(c){
				if( c !== null ) visit(c);
			});
		});
	})(tree.root);
	// description of what hangs on a step: the faces behind it, through
	// the arrow tree when b >= 2
	function describe(node)
	{
		if( typeof node == "number" ) return "face of degree " + 2*tree.faces[node].m;
		if( "angle" in node ) return "face of degree " + 2*tree.faces[node.angle].m;
		return "[" + node.parts.map(function(part,i){
			return node.sizes[i] + " arrow" + (node.sizes[i] > 1 ? "s" : "")
				+ ": " + describe(part);
		}).join(", ") + "]";
	}
	order.forEach(function(f){
		var face = tree.faces[f];
		var heights = [0];
		face.word.forEach(function(letter){
			heights.push(heights[heights.length-1] +
				(letter == "d" ? -1 : letter == "h" ? 0 : 1));
		});
		var max = Math.max.apply(null,heights), min = Math.min.apply(null,heights);
		var div = panel.append("div").attr("class","profile");
		var svg = div.append("svg")
			.attr("width",dx*face.word.length + 2*margin)
			.attr("height",dy*(max-min) + 2*margin)
			.style("background",profileColour(f));
		face.word.forEach(function(letter,step){
			var child = face.children[step];
			svg.append("line")
				.attr("x1",margin + dx*step)
				.attr("y1",margin + dy*(max-heights[step]))
				.attr("x2",margin + dx*(step+1))
				.attr("y2",margin + dy*(max-heights[step+1]))
				.style("stroke",child !== null ? d3.rgb(profileColour(
					CMap.sliceTreeLeaves(child)[0])).darker(1.5) : "#404040")
				.style("stroke-width",child !== null ? 4 : 1.2)
				.style("stroke-dasharray",letter == "d" ? "3,2" : null)
				.append("title").text(child !== null ? describe(child) :
					letter == "e" ? "empty slice" : "trivial slice");
			// wide invisible line over the step: hovering it shows in the
			// map the side of the face it stands for
			svg.append("line")
				.attr("x1",margin + dx*step)
				.attr("y1",margin + dy*(max-heights[step]))
				.attr("x2",margin + dx*(step+1))
				.attr("y2",margin + dy*(max-heights[step+1]))
				.style("stroke","#000000").style("stroke-opacity",0)
				.style("stroke-width",9)
				.on("mouseover",function(){
					swapHighlight = tree.sideEdge ? [tree.sideEdge(f,step)] : [];
					updateSwapHighlight();
				})
				.on("mouseout",function(){
					swapHighlight = [];
					updateSwapHighlight();
				});
		});
		// A click on a joint of the profile exchanges the two steps around
		// it, with whatever they carry, and the slice is glued again. The
		// tree of faces is otherwise unchanged.
		face.word.forEach(function(letter,step){
			if( step == 0 || letter == face.word[step-1]
				|| tree.editable === false )
			{
				return;
			}
			svg.append("circle")
				.attr("cx",margin + dx*step)
				.attr("cy",margin + dy*(max-heights[step]))
				.attr("r",3.5)
				.style("fill","#ffffff")
				.style("stroke","#404040")
				.style("cursor","pointer")
				// show in the map the two sides that a click would exchange
				.on("mouseover",function(){
					swapHighlight = tree.sideEdge ?
						[tree.sideEdge(f,step-1),tree.sideEdge(f,step)] : [];
					updateSwapHighlight();
				})
				.on("mouseout",function(){
					swapHighlight = [];
					updateSwapHighlight();
				})
				.on("click",function(){
					swapHighlight = [];
					updateSwapHighlight();
					var word = face.word.slice();
					word[step-1] = face.word[step];
					word[step] = face.word[step-1];
					if( currentSliceTight && word.join("").indexOf("de") >= 0 )
					{
						return; // would create a vertex of degree one
					}
					face.word = word;
					var child = face.children[step-1];
					face.children[step-1] = face.children[step];
					face.children[step] = child;
					addStateToUndoHistory();
					view.clearSelection();
					drawSliceTree(tree);
				});
		});
		// degree of the face and tilt of the slice of which it is the
		// base face (where its profile ends)
		var special = face.word.length == 0;
		div.append("span").text("d:" + (special ? 2*face.m : face.word.length+1)
			+ ",t:" + (special ? 2*face.m-1 : heights[heights.length-1]));
	});
}

// Load indicator of the force layout, in a corner of the page
(function(){
	var indicator = d3.select("body").append("div").attr("id","fpsindicator");
	setInterval(function(){
		var s = force.stats();
		var text = !force.enabled() ? "physics off" :
			!s.running ? "physics idle" :
			s.rate.toFixed(0) + " updates/s, " + s.tickMs.toFixed(1) + " ms each";
		if( s.rejected > 0 )
		{
			text += " | " + s.rejected + " rejected";
		}
		// fraction of the time spent in the physics
		var load = s.running ? s.rate * s.tickMs / 1000 : 0;
		indicator.text(text)
			.classed("busy", load > 0.5)
			.classed("overloaded", s.running && s.tickMs > 50);
	},500);
})();

var control = CMap.ControlPanel(".panelcontainer");

var filepanel = control.addPanel("file","File",false,function(){});
var fileload = filepanel.addEmpty();
fileload.append("input").attr("type","file")
	.attr("id","fileinput")
	.attr("accept",".json,.svg")
	.style("display","none")
	.on("change",function(){
		var file = this.files[0];
		var reader = new FileReader();
		reader.onload = function(e) {
			var json;
			try{
				// first try parsing as pure JSON
				json = JSON.parse(reader.result);
			}catch(e){
				// otherwise try to find CDATA-field in file and parse that
				var cdata = reader.result.split('<jsondata><'+'![CDATA[');
				if( cdata.length < 2 )
					return;
				cdata = cdata[1].split(']]>')[0];
				try{
					json = JSON.parse(cdata);
				}catch(e2){
					return;	
				}
			}
			planarmap.fromJSON(json);
			view.updateLayers(true);
			view.updatePositions();
			force.resume();
		}
		reader.readAsText(file);

		this.value = "";
	});

	
fileload.append("input").attr("type","button")
	.attr("value","Load JSON or SVG...")
	.on("click",function(){
		document.getElementById("fileinput").click();
	});
	
	
(function(){
	var exampleselect = filepanel.addEmpty().append("select")
		.on("change",function(){
			if( this.value == "randommap" )
			{
				var numEdges = parseInt(
					prompt("Number of edges of the random map?","15"));
				if( numEdges >= 1 )
				{
					addStateToUndoHistory();
					view.clearSelection();
					generateRandomMap(numEdges);
				}
			} else if( this.value != "" )
			{
				// make copy of example data
				addStateToUndoHistory();
				view.clearSelection();
				var json = JSON.parse(JSON.stringify(exampledata[this.value]));
				planarmap.fromJSON(json);
				view.updateLayers(true);
				view.updatePositions();
			}
			this.value="";
			this.blur();
		});
	exampleselect
		.append("option")
		.attr("class","selectheader")
		.text("---- Load example ----")
		.attr("value","");
		
	var examples = [
		["Triangulation","triangulation"],
		["Quadrangulation","quadrangulation"],
		["Plane tree","tree"],
		["Square grid","squaregrid"],
		["Goldner-Harary","goldner-harary"],
		["Dodecahedron","dodecahedron"],
		["Random map...","randommap"]
	];
	
	exampleselect.selectAll("option.selectoption")
			.data(examples)
			.enter().append("option")
			.attr("class","selectoption")
			.attr("value",function(d){ return d[1];})
			.text(function(d){return d[0];});		
})();
	
function downloadfile(filename, text) {
    var pom = document.createElement('a');
    pom.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(text));
    pom.setAttribute('download', filename);

    if (document.createEvent) {
        var event = document.createEvent('MouseEvents');
        event.initEvent('click', true, true);
        pom.dispatchEvent(event);
    }
    else {
        pom.click();
    }
}
var filedownload = filepanel.addEmpty();
filedownload.append("input").attr("type","button")
	.attr("value","Download JSON")
	.on("click",function(){
		view.clearSelection();
		downloadfile("map.json",JSON.stringify(planarmap));

	});
var svgdownload = filepanel.addEmpty()
	.append("input").attr("type","button")
	.attr("value","Download SVG")
	.on("click",function(){
		view.clearSelection();
		var content = d3.select("#pmap").html();
		var div = d3.select("body").append("div")
			.style("display","none")
			.html(content);
		div.select("#zoomgroup").attr("transform",null);
		div.select(".backgroundLayer").remove();
		div.select(".helpLineLayer").remove();
		div.select(".cornerLayer").remove();
		
		// Extract bounding box from original svg.
		// For some reason one cannot do so for an SVG with display:none.
		var rect = d3.select("#pmap .edgelayer").node().getBBox();
		var margin = 5;
		rect.x -= margin;
		rect.y -= margin;
		rect.width += 2*margin;
		rect.height += 2*margin;
		
		if( typeof overrideBBox != 'undefined' ) rect = overrideBBox;
		
		div.select("svg").attr("id","svgcopy")
			.attr("viewBox",rect.x + " " + rect.y + " " + rect.width + " " + rect.height)
			.append("jsondata").text("<!"+"[CDATA[" + 
				JSON.stringify(planarmap) + "]]>");
		
		crowbar.downloadById("svgcopy",
			["stroke","stroke-width","fill"] );	
		div.remove();

	});
filepanel.addEmpty()
	.append("input").attr("type","button")
	.attr("value","Clear (single edge map)")
	.on("click",function(){
		addStateToUndoHistory();
		planarmap.singleEdgeMap();
		view.updateLayers();
		view.updatePositions();
	});

control.addPanel("forcelayout","Force layout",
	true, function(){ force.resume(); })
	.addToggle("Force","Off","On",force.enabled)
	.addSlider("Spring coupling","springcoupling",
		force.springCoupling, 0.2, 10, 0.2)
	.addSlider("Spring length","springlength",
		force.springLength, 0.2, 2.5, 0.1)
	.addSlider("Repulsion power","repulsionpower",
		force.repulsionPower, 0.3, 2, 0.1)
	.addSlider("Centering force","centerpullcoupling",
		force.centerPullCoupling, 0., 5, 0.1)
	.addSlider("Initial stepsize","initialstepsize",
		force.initialStepsize, 0.0005, 0.03, 0.0005)
	.addSlider("Lower threshold","lowerthreshold",
		force.lowerThreshold, 0.0, 0.2, 0.005)	
	.addSlider("Max updates per second","maxrate",
		force.maxRate, 1, 60, 1)
	.addSlider("Shorter edges far from the outer face","depthscaling",
		depthScaling, 0, 2, 0.1)
	.addToggle("Upright","Off","On",sliceUprightOption)
		;	

function getAllClasses(map) {
	var classes = {};
	function addclass(f){
		for( thisclass in f.class )
		{
			classes[thisclass] = classes[thisclass] || f.class[thisclass];
		}
	}
	map.faces().forEach(addclass);
	map.edges().forEach(addclass);
	map.nodes().forEach(addclass);

	return Object.keys(classes);
}

var classes = getAllClasses(planarmap);
// Panel "Random slice": degrees of the inner faces, irreducibility parameter
// b, and whether vertices of degree one are forbidden. The fields keep
// their values from one generation to the next.
(function(){
	var panel = control.addPanel("randomslice","Random b-slice",false);
	// link to the article that describes these slices; a click on it must
	// not fold the panel
	panel.header.append("a")
		.attr("href","https://escholarship.org/uc/item/4qn653r2")
		.attr("target","_blank")
		.attr("title","The article: escholarship.org/uc/item/4qn653r2")
		.attr("class","articlelink")
		.on("click",function(){ d3.event.stopPropagation(); })
		.append("svg").attr("viewBox","0 0 12 14").attr("width",12).attr("height",14)
		.append("path")
		.attr("d","M1.5,0.5h6l3,3v10h-9zM7.5,0.5v3h3M3.5,6.5h5M3.5,8.5h5M3.5,10.5h5");
	var degreesInput = panel.addEmpty().text("Face degrees ")
		.append("input").attr("type","text").attr("size",18)
		.attr("pattern","\\s*[1-9]\\d*\\s*(,\\s*[1-9]\\d*\\s*)*")
		.property("value","4,6,4,8,4,6,4");
	var line = panel.addEmpty();
	line.append("span").text("b ");
	var bInput = line.append("input").attr("type","number")
		.attr("min",0).attr("max",6).style("width","3em")
		.property("value",0);
	var tightInput = line.append("label").text(" tight ")
		.append("input").attr("type","checkbox");
	line.append("span").text(" ");
	var message = panel.addEmpty().style("color","#ffb0a0");
	var treeInput = panel.addEmpty().append("label").text("show arrow tree ")
		.append("input").attr("type","checkbox")
		.property("checked",treeLayerOption())
		.on("change",function(){
			treeLayerOption(this.checked);
		});
	// Enter in any of the fields generates
	[degreesInput,bInput,tightInput,treeInput].forEach(function(input){
		input.on("keydown",function(){
			if( d3.event.key == "Enter" ) generate();
		});
	});
	line.append("button").text("Generate").on("click",generate);
	function generate(){
		var text = degreesInput.property("value");
		var b = parseInt(bInput.property("value")) || 0;
		var degrees = text.split(",").map(function(x){ return parseInt(x); });
		var problem = "";
		if( !/^\s*[1-9]\d*\s*(,\s*[1-9]\d*\s*)*$/.test(text) )
		{
			problem = "Expected: even numbers separated by commas.";
		} else if( degrees.some(function(x){ return x % 2 != 0; }) )
		{
			problem = "The degrees must be even.";
		} else if( b < 0 || degrees.some(function(x){ return x < 2*b; }) )
		{
			problem = "The degrees must be at least 2b.";
		}
		if( problem == "" )
		{
			try {
				var tree = CMap.randomSliceTree(
					degrees.map(function(x){ return x/2; }),
					tightInput.property("checked"),b);
				addStateToUndoHistory();
				view.clearSelection();
				currentSliceTight = tightInput.property("checked");
				drawSliceTree(tree);
			} catch(e) {
				problem = "No slice with these faces.";
			}
		}
		message.text(problem);
		degreesInput.style("outline",problem == "" ? null : "2px solid #ff6040");
	}
})();

var selectpanel = control.addPanel("select","Selection",true);

selectpanel.addEmpty()
	.append("input").attr("type","button")
	.attr("value","Select none")
	.on("click",function(){
		view.clearSelection();
	}); 
var dropdown = selectpanel.addEmpty()
	.append("select")
	.on("focus",function(){
		classes = getAllClasses(planarmap);
		d3.select(this).selectAll("option.selectoption")
			.data(classes,function(d){ return d;})
			.enter().append("option")
			.attr("class","selectoption")
			.attr("value",function(d){ return d;})
			.text(function(d){return d;});
	})
	.on("change",function(event){
		var selectClass = this.value;
		planarmap.forEach(function(obj){
			if( obj.class[selectClass] )
			{
				view.addToSelection(obj);
			}
		});
		view.updateLayers();
		this.value = "";
		this.blur();
	})
	.append("option")
	.attr("class","selectheader")
	.text("--- Select all of class ---")
	.attr("value","");
	
var setclassDropDown = selectpanel.addEmpty();
setclassDropDown
	.append("input")
	.attr("list","selectclasses")
	.attr("value","Set class ...")
	.on("change",function(event){
		addStateToUndoHistory();
		var classname = this.value;
		view.getSelection().faces.forEach(function(f){
			f.class[classname] = true;
		});
		view.getSelection().edges.forEach(function(e){
			e.class[classname] = true;
		});
		view.getSelection().nodes.forEach(function(n){
			n.class[classname] = true;
		});		
		var selectClass = this.value;
		planarmap.forEach(function(obj){
			if( obj.class[selectClass] )
			{
				view.addToSelection(obj);
			}
		});
		view.updateLayers();
		this.value = "Set class ...";
	})
	.on("focus",function(){
		this.value = "";
		classes = getAllClasses(planarmap);
		var allowedClasses = classes.filter(function(x){
			return ["face","edge","node"].indexOf(x) < 0;
		});
		d3.select("#selectclasses").selectAll("option")
			.data(allowedClasses,function(d){ return d;})
			.enter().append("option")
			.attr("value",function(d){ return d;})
			.text(function(d){return d;});
	})
	.append("datalist")
	.attr("id","selectclasses");
	
selectpanel.addEmpty()
	.append("input").attr("type","button")
	.attr("value","Clear classes of selection")
	.on("click",function(){
		addStateToUndoHistory();
		view.getSelection().faces.forEach(function(f){
			for( var key in f.class ) {
				if(f.class.hasOwnProperty(key) && key != "face" )
				{
					f.class[key] = false;
				}
			}
		});
		view.getSelection().edges.forEach(function(e){
			for( var key in e.class ) {
				if(e.class.hasOwnProperty(key) && key != "edge" )
				{
					e.class[key] = false;
				}
			}
		});
		view.getSelection().nodes.forEach(function(n){
			for( var key in n.class ) {
				if(n.class.hasOwnProperty(key) && key != "node" )
				{
					n.class[key] = false;
				}
			}
		});				
	}); 
	
var fillcolorpicker=selectpanel.addEmpty();
fillcolorpicker
	.append("label")
	.attr("class","colorpicklabel")
	.attr("for","fillcolorpicker")
	.text("Fill:");
fillcolorpicker
	.append("input").attr("type","text")
	.attr("id","fillcolorpicker")
	.attr("class","color");
var strokecolorpicker=selectpanel.addEmpty();
strokecolorpicker
	.append("label")
	.attr("class","colorpicklabel")
	.text("Stroke:")
	.attr("for","strokecolorpicker");
strokecolorpicker	
	.append("input").attr("type","text")
	.attr("id","strokecolorpicker")
	.attr("class","color");
	
selectpanel.addEmpty()
	.append("input").attr("type","button")
	.attr("value","Clear styles of selection")
	.on("click",function(){
		addStateToUndoHistory();
		var clearstyle = function(obj){
			if( obj.attr.style )
			{
				for (var key in obj.attr.style){
					if (obj.attr.style.hasOwnProperty(key)){
						obj.attr.style[key] = null;
						//delete obj.attr.style[key];
					}
				}			
			}
		};
		view.getSelection().faces.forEach(clearstyle);
		view.getSelection().edges.forEach(clearstyle);
		view.getSelection().nodes.forEach(clearstyle);
		view.updateLayers();
	}); 	
	
function selectionStrokeWidth(width)	{
	if (!arguments.length) {
		return 1.0;//view.getSelection()
	}
	view.getSelection().edges.forEach(function(e){
		if( !e.attr.style ) 
		{
			e.attr["style"] = {};
		}
		e.attr.style["stroke-width"] = width;
	});
	view.getSelection().nodes.forEach(function(n){
		if( !n.attr.style ) 
		{
			n.attr["style"] = {};
		}
		n.attr.style["stroke-width"] = width;
	});
	view.updateLayers();
}
selectpanel.addSlider("Stroke-width","strokewidth", selectionStrokeWidth, 0.4, 3.0, 0.1 );
function selectionNodeSize(size)	{
	if (!arguments.length) {
		return 1.0;//view.getSelection()
	}
	view.getSelection().nodes.forEach(function(n){
		n.attr["relativeradius"] = size;
	});
	view.updateLayers();
}
selectpanel.addSlider("Node size","nodesize", selectionNodeSize, 0.2, 3.0, 0.1 );
// Dash pattern of the selected edges; 0 means a solid line.
function selectionStrokeDash(length)	{
	if (!arguments.length) {
		return 0.0;
	}
	view.getSelection().edges.forEach(function(e){
		if( !e.attr.style ) 
		{
			e.attr["style"] = {};
		}
		if( length == 0.0 )
		{
			e.attr.style["stroke-dasharray"] = '';
		} else
		{
			e.attr.style["stroke-dasharray"] = (length*3) + "," + (length*2);
		}
	});
	view.updateLayers();
}
selectpanel.addSlider("Stroke dash","strokedash", selectionStrokeDash, 0.0, 5.0, 0.1 );
	
function OnColorChanged(selectedColor, colorPickerIndex) {
	addStateToUndoHistory();
	view.getSelection().faces.forEach(function(f){
		if( !f.attr.style )
		{
			f.attr.style = {};
		}
		if( colorPickerIndex == 0 ) {
			f.attr.style.fill = selectedColor;
		} else if( colorPickerIndex == 1 ) {
			f.attr.style.stroke = selectedColor;
		}		
	});
	view.getSelection().nodes.forEach(function(n){
		if( !n.attr.style )
		{
			n.attr.style = {};
		}
		if( colorPickerIndex == 0 ) {
			n.attr.style.fill = selectedColor;
		} else if( colorPickerIndex == 1 ) {
			n.attr.style.stroke = selectedColor;
		}
	});
	view.getSelection().edges.forEach(function(e){
		if( !e.attr.style )
		{
			e.attr.style = {};
		}
		if( colorPickerIndex == 0 ) {
		} else if( colorPickerIndex == 1 ) {
			e.attr.style.stroke = selectedColor;
		}
	});
	view.updateLayers();		
}
	
d3.select("body").on("keydown",function(){
	// no shortcut while typing in a field of the control panel
	var target = d3.event.target;
	if( target && target.tagName == "INPUT"
		&& (target.type == "text" || target.type == "number") )
	{
		return;
	}
	// Shortcuts are identified by the name of the key rather than by its
	// code. Letters are taken in lower case, so that Caps Lock does not
	// disable them; Shift is tested separately where it matters.
	var key = d3.event.key;
	if( key.length == 1 )
	{
		key = key.toLowerCase();
	}
	switch( key ) {
		case "Delete":
			deleteEdge();
			break;
		case "z":
			if( d3.event.ctrlKey )
			{
				performUndo();
			}
			break;
		case "e":
			createEdge();
			break;
		case "o":
			makeOuter();
			break;
		case "ArrowLeft":
			moveSelection(-1,0);
			break;
		case "ArrowRight":
			moveSelection(1,0);
			break;
		case "ArrowUp":
			moveSelection(0,1);
			break;
		case "ArrowDown":
			moveSelection(0,-1);
			break;
		case "s":
			splitVertexOrEdge();
			break;
		case "t": // T or Shift + T
			sliceMap();
			break;
		case "k":
			closeSlice();
			break;
		case "b":
			bendEdges();
			break;
		case "m":
			toggleMarker();
			break;
		case "f":
			fixVertices(true);
			break;
		case "u": // U or Shift + U
			setUnexplored(d3.event.shiftKey);
			break;
		case "r":
			fixVertices(false);
			break;
		case "d":
			drawDual();
			break;
		case "c":
			startContractEdge();
			break;
		case "g":
			startGlueEdges();
			break;
		case "h":
			toggleShowControls();
			break;
		case "p":
			startPeelStep();
			break;
		default:
			// The digits are still read from the key code: the character
			// produced by Shift + digit depends on the keyboard layout.
			if ( d3.event.shiftKey && d3.event.keyCode >= 50 && d3.event.keyCode <= 57 ) // Shift + 2-9
			{
				createLoop(d3.event.keyCode-48);
			} else if ( d3.event.keyCode >= 50 && d3.event.keyCode <= 57 ) // 2-9
			{
				createFace(d3.event.keyCode-48);
			}
	}
});

function copyAttributes(fromObject,toObject)
{
	toObject.class = toObject.class || {};
	for(var key in toObject.class)
	{
		if( toObject.class.hasOwnProperty(key) )
		{
			toObject.class[key] = false;
		}
	}
	for(var key in fromObject.class)
	{
		if( fromObject.class.hasOwnProperty(key) )
		{
			toObject.class[key] = fromObject.class[key];
		}
	}
	toObject.attr.style = toObject.attr.style || {};
	for(var key in toObject.attr.style)
	{
		if( toObject.attr.style.hasOwnProperty(key) )
		{
			toObject.attr.style[key] = null;
		}
	}

	for(var key in fromObject.attr.style)
	{
		if( fromObject.attr.style.hasOwnProperty(key) )
		{
			toObject.attr.style[key] = fromObject.attr.style[key];
		}
	}
	if( fromObject.attr.relativeradius )
	{
		toObject.attr.relativeradius = fromObject.attr.relativeradius;
	}
}

var undoHistory = [];
function performUndo()
{
	if( undoHistory.length > 0 )
	{
		view.clearSelection();
		force.stop();
		planarmap.fromJSON(JSON.parse(undoHistory.pop()));
		planarmap.edges().forEach(function(e){
			e.attr.selected = false;
			e.attr.rightcornerselected = false;
			e.attr.leftcornerselected = false;
		});
		planarmap.faces().forEach(function(f){
			f.attr.selected = false;
		});
		planarmap.nodes().forEach(function(n){
			n.attr.selected = false;
		});	
		view.updateLayers(true);
		view.updatePositions();		
		force.resume();
	}
}
function addStateToUndoHistory()
{
	undoHistory.push( JSON.stringify(planarmap) );
}

function toggleShowControls()
{
	var list = document.getElementById("controllist");
    list.style.display = (list.style.display == "none") ? "block" : "none";
}

function moveSelection(alongface,alongvertex)
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.edges.length == 0 &&
		selection.corners.length == 2 )
	{
		// Two corners: move the second one, keep the first one with Shift.
		var corner0 = selection.corners[0];
		var corner1 = selection.corners[1];
		view.clearSelection();
		if( d3.event.shiftKey )
		{
			view.addToSelection(corner0);
		}
		if( alongface == 1 )
		{
			view.addToSelection(corner1.next());
		}
		if( alongface == -1 )
		{
			view.addToSelection(corner1.prev());
		}
		if( alongvertex == -1 )
		{
			view.addToSelection(corner1.reverse().next());
		}
		if( alongvertex == 1 )
		{
			view.addToSelection(corner1.prev().reverse());
		}		
		view.updateLayers();
	} else if( selection.corners.length >= 1 )
	{
		// Otherwise move the last selected corner (the rest of the
		// selection is kept with Shift).
		var corner = selection.corners[selection.corners.length-1];
		if( !d3.event.shiftKey )
		{
			view.clearSelection();
		}
		if( alongface == 1 )
		{
			view.addToSelection(corner.next());
		}
		if( alongface == -1 )
		{
			view.addToSelection(corner.prev());
		}
		if( alongvertex == -1 )
		{
			view.addToSelection(corner.reverse().next());
		}
		if( alongvertex == 1 )
		{
			view.addToSelection(corner.prev().reverse());
		}		
		view.updateLayers();
	} else
	{
		// No corner selected: start from a corner of a selected face, edge
		// or node, and from the outer face if nothing is selected.
		var selectcorner;
		if( selection.faces.length >= 1 )
		{
			selectcorner = getRandomElement(
				getRandomElement(selection.faces).edges);
		} else if( selection.edges.length >= 1 )
		{
			selectcorner = getRandomElement(selection.edges).getOriented();
		} else if( selection.nodes.length >= 1 )
		{
			selectcorner = getRandomElement(
				getRandomElement(selection.nodes).edges);
		} else
		{
			selectcorner = getRandomElement(planarmap.outerface().edges);
		}
		view.clearSelection();
		view.addToSelection(selectcorner);
		view.updateLayers();
	}
}

function createEdge()
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.edges.length == 0 )	
	{
		if( selection.corners.length == 1 )
		{
			addStateToUndoHistory();
			var edge = selection.corners[0];
			view.clearSelection();
			var newedge = planarmap.insertEdgeNextTo(edge);
			copyAttributes(edge.edge,newedge);
			copyAttributes(newedge.start,newedge.end);
			view.addToSelection(newedge);
		} else if( selection.corners.length == 2 
			&& selection.corners[0].left() ==
			   selection.corners[1].left() )
		{
			addStateToUndoHistory();
			var edge1 = selection.corners[0],
				edge2 = selection.corners[1];
			view.clearSelection();
			var edge = planarmap.insertDiagonal(edge1.left(),[edge1,edge2]);
			copyAttributes(edge.left,edge.right);
			copyAttributes(edge1.edge,edge);
			view.addToSelection(edge);
		}
		view.updateLayers();
		view.updatePositions();
	}	
}

// Move an edge between an inner face and the outer face to the other side
// of the map: a copy of it is drawn around the whole map, then the edge
// itself is removed. The inner face becomes the outer face, and what was
// the outer face is now an inner face. Returns the new edge.
function swapEdge(edge)
{
	// corners of the outer face at both ends of the edge
	var cornerend = edge.getOriented(!edge.left.layout.outer);
	var cornerstart = cornerend.next();
	// attributes of the inner face, to be given to the new outer face
	var savedattributes = new CMap.Face();
	copyAttributes(edge.left.layout.outer ? edge.right : edge.left,
		savedattributes);

	var newedge = planarmap.insertDiagonal(planarmap.outerface(),
		[cornerstart,cornerend], {outer: "left"});
	copyAttributes(planarmap.outerface(), newedge.right);
	copyAttributes(edge,newedge);
	planarmap.removeEdge(edge);
	copyAttributes(savedattributes, planarmap.outerface());
	return newedge;
}

// Make an inner face that is adjacent to the outer face the new outer
// face, by swapping one of the edges they share: the one drawn with the
// largest number of segments, and the longest one in case of a tie.
// Returns the new outer face.
function borderFaceToOuter(face)
{
	var maxEdgeSegments = -1, maxLength = 0, bestEdge = null;
	face.edges.forEach(function(oredge){
		var edge = oredge.edge;
		if( oredge.right().layout.outer && (
			edge.layout.vert.length > maxEdgeSegments ||
			(edge.layout.vert.length == maxEdgeSegments
				&& CMap.edgeLength(edge) > maxLength) ) )
		{
			bestEdge = edge;
			maxEdgeSegments = edge.layout.vert.length;
			maxLength = CMap.edgeLength(edge);
		}
	});
	if( bestEdge == null )
	{
		throw "Face is not adjacent to the outer face";
	}
	return swapEdge(bestEdge).left;
}

// Make any face the outer face: the faces on a shortest dual path from the
// current outer face to it become the outer face one after the other, with
// a delay of timeout milliseconds between two of them so that the layout
// has time to adapt.
function faceToOuter(face, timeout)
{
	timeout = defaultFor(timeout, 200);
	var distLabel = "distFromNewOuter";
	CMap.dualGraphDistance(planarmap, face, distLabel);

	var curFace = planarmap.outerface();
	var delay = timeout/20;
	while( curFace.attr[distLabel] > 0 )
	{
		curFace = curFace.edges.filter(function(oredge){
			return oredge.right().attr[distLabel] < curFace.attr[distLabel];
		})[0].right();
		setTimeout(function(nextFace){
			borderFaceToOuter(nextFace);
			view.updateLayers();
			view.updatePositions();
		}, delay, curFace);
		delay += timeout;
	}
}

// Make the selected face, or the face of the selected corner, the outer
// face. With an edge of the outer face selected, swap that edge.
function makeOuter()
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.edges.length == 1 &&
		selection.corners.length == 0 )
	{
		var edge = selection.edges[0];
		if( !edge.left.layout.outer && !edge.right.layout.outer )
		{
			return;
		}
		addStateToUndoHistory();
		view.clearSelection();
		edge = swapEdge(edge);
		view.addToSelection(edge);
		view.updateLayers();
		view.updatePositions();
	} else if( selection.nodes.length == 0 &&
		selection.edges.length == 0 &&
		selection.faces.length + selection.corners.length == 1 )
	{
		var face = selection.faces.length == 1 ?
			selection.faces[0] : selection.corners[0].left();
		addStateToUndoHistory();
		view.clearSelection();
		faceToOuter(face);
		view.updateLayers();
		view.updatePositions();
	}
}

function splitVertexOrEdge()
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 0 &&
		selection.edges.length == 1 )	
	{
		var splitedge = selection.edges[0].getOriented();
		view.clearSelection();
		addStateToUndoHistory();
		planarmap.splitEdge(splitedge);
		copyAttributes(splitedge.edge,splitedge.next().edge);
		copyAttributes(splitedge.start(),splitedge.end());
		view.addToSelection(splitedge.next().edge);
		view.updateLayers();
		view.updatePositions();
	} else if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 2 &&
		selection.edges.length == 0 )	
	{
		if( selection.corners[0].start() ==
			selection.corners[1].start() )
		{
			var corner1 = selection.corners[0],
				corner2 = selection.corners[1];
			view.clearSelection();
			addStateToUndoHistory();
			var newedge = planarmap.splitVertex([corner1,corner2]);
			copyAttributes(newedge.getOriented().prev().edge,newedge);
			copyAttributes(newedge.start,newedge.end);
			view.addToSelection(newedge);
			view.updateLayers();
			view.updatePositions();
		}
	}	
}

// With one edge (the base) and one node (the apex) selected, mark the slice
// they define: the leftmost geodesic from the base to the apex is coloured
// and the nodes are labelled by their distance to the apex. With Shift, the
// map is also cut open along that geodesic, step by step, and the new face
// is made the outer face.
function sliceMap()
{
	var selection = view.getSelection();
	// the base is the selected edge, or the edge of the selected corner
	if( selection.faces.length == 0 &&
		selection.nodes.length == 1 &&
		selection.edges.length + selection.corners.length == 1 )
	{
		var baseEdge = selection.edges.length == 1 ?
			selection.edges[0] : selection.corners[0].edge;
		var apexNode = selection.nodes[0];
		var open = d3.event.shiftKey;
		addStateToUndoHistory();
		view.clearSelection();
		// a new slice replaces whatever slice was marked before
		clearSliceMarks();
		var slice = CMap.slice(planarmap,baseEdge,apexNode);
		view.nodeText(function(node){
			return node.attr[slice.distanceLabel];
		});
		view.updateLayers();
		view.updatePositions();
		if( open )
		{
			slice.runAsync(relaxAfterStep,function(){
				if( slice.sliceFace() !== null )
				{
					faceToOuter(slice.sliceFace());
				}
				showOpenedSliceProfiles(slice,baseEdge,apexNode);
				view.updateLayers();
				view.updatePositions();
			},sliceStepDelay);
		}
	}
}
// After a slice has been opened: if the map is bipartite and the ends of
// the base are at different distances from the apex, decompose the slice
// into its tree of faces, colour the faces and show their proximity
// profiles. Otherwise the panel is emptied.
function showOpenedSliceProfiles(slice,baseEdge,apexNode)
{
	var label = slice.distanceLabel;
	var base = baseEdge.getOriented(
		baseEdge.start.attr[label] < baseEdge.end.attr[label]);
	// same distance at both ends: a slice on each side of the base
	var both = baseEdge.start.attr[label] == baseEdge.end.attr[label];
	if( baseEdge.start == baseEdge.end || slice.sliceFace() === null
		|| (!both && base.right() != slice.sliceFace()) )
	{
		showProfiles(null);
		return;
	}
	var tree = CMap.sliceProfiles(planarmap,base,apexNode,
		both ? slice.sliceFace() : undefined);
	tree.sideEdge = function(f,step){
		return tree.faces[f].corners[step+1].edge;
	};
	// with horizontal steps the slice cannot be glued back: no editing
	tree.editable = !both && tree.faces.every(function(f){
		return f.word.indexOf("h") < 0;
	});
	tree.faces.forEach(function(f,i){
		f.face.attr.style = f.face.attr.style || {};
		f.face.attr.style.fill = profileColour(i);
		f.face.attr.profilefill = true;
	});
	showProfiles(tree);
}
// time between two steps of the opening of a slice, in milliseconds
var sliceStepDelay = 300;

function deleteEdge()
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 0 &&
		selection.edges.length == 1 )
	{
		var edge = selection.edges[0];
		if( !(edge.start.edges.length > 1 && edge.end.edges.length > 1
			&& edge.left == edge.right) && planarmap.numEdges() > 1 )
		{
			view.clearSelection();
			addStateToUndoHistory();
			planarmap.removeEdge(edge);
			view.updateLayers();
			view.updatePositions();
		}
	}
	if( selection.faces.length == 1 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 0 &&
		selection.edges.length == 0 )
	{
		var face = selection.faces[0];
		var outeredges = face.edges.filter(function(e){ return e.right().layout && e.right().layout.outer; });		
		var nextdelete;
		while( (nextdelete = outeredges.filter(function(e) {
				return (e.start().edges.length == 1 || e.end().edges.length == 1
					|| e.left() != e.right() ) && planarmap.numEdges() > 1;
			})).length > 0 )
		{
			outeredges.splice(outeredges.indexOf(nextdelete[0]),1);
			planarmap.removeEdge(nextdelete[0].edge);
		}
		view.updateLayers();
		view.updatePositions();
	}
}

function toggleMarker()
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length > 0 &&
		selection.edges.length == 0 )
	{
		addStateToUndoHistory();
		selection.corners.forEach(function(oredge){
			if( !oredge.edge.attr.marker )
			{
				oredge.edge.attr.marker = {};
			}
			if( !oredge.reversed )
			{
				if( !oredge.edge.attr.marker.start || oredge.edge.attr.marker.start != "arrow" )
				{
					oredge.edge.attr.marker.start = "arrow";
				} else
				{
					oredge.edge.attr.marker.start = "";
				}
			} else
			{
				if( !oredge.edge.attr.marker.end || oredge.edge.attr.marker.end != "arrow" )
				{
					oredge.edge.attr.marker.end = "arrow";
				} else
				{
					oredge.edge.attr.marker.end = "";
				}
			}		
		});
		view.updateLayers();
	}
}

function fixVertices(fix)
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length > 0 &&
		selection.corners.length == 0 &&
		selection.edges.length == 0 )
	{
		addStateToUndoHistory();
		selection.nodes.forEach(function(node){
			if( !node.layout )
			{
				node.layout = {};
			}
			node.layout.fixed = fix;
		});
		view.updateLayers();
	}
}

function drawDual()
{
	addStateToUndoHistory();
	var selection = view.getSelection();
	if( selection.faces.length > 0 )
	{
		CMap.addPartialDualMap(planarmap,selection.faces);
	} else {
		CMap.addDualMap(planarmap,d3.event.shiftKey);
	}
	view.clearSelection();
	planarmap.edges().forEach(function(edge){
		if( edge.start.class["intersection"] || edge.end.class["intersection"] )
		{
			edge.layout.relSpringLength = 0.5;
			edge.layout.relRepulsionStrength = 0.5;
		}
	})
	view.updateLayers();
	view.updatePositions();	
}

function createFace(degree)
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 1 &&
		selection.edges.length == 0 )
	{
		
		addStateToUndoHistory();
		var corners = [selection.corners[0], selection.corners[0].next()];
		view.clearSelection();
		var comment = {};
		if( corners[0].left().layout.outer )
		{
			comment["outer"] = corners[0].isEqual(corners[1]) ? "right" : "left";
		}
		var newedges = [
			planarmap.insertDiagonal(corners[0].left(),
				[corners[0],corners[1]],comment)
		];
		copyAttributes(corners[0].edge,newedges[0]);
		copyAttributes(corners[0].right(),corners[0].left());
		corners[0].left().class["loopface"] = false;
		
		while( newedges.length + 1 < degree )
		{
			var longestedge;
			var longestlength = 0.0;
			newedges.forEach(function(edge){
				var length = CMap.edgeLength(edge);
				if( length > longestlength )
				{
					longestlength = length;
					longestedge = edge;
				}
			});
			planarmap.splitEdge(longestedge.getOriented());
			copyAttributes(longestedge,longestedge.getOriented().next().edge);
			copyAttributes(longestedge.start,longestedge.end);
			newedges.push( longestedge.getOriented().next().edge );
		}
		view.updateLayers();
		view.updatePositions();		
	}
}

function setUnexplored(pointed)
{
	var selection = view.getSelection();
	if( selection.faces.length > 0 || selection.corners.length > 0 )
	{
		addStateToUndoHistory();
		selection.faces.forEach(function(face){
			face.class["unexplored"] = true;
			face.class["pointed"] = pointed;
		});
		selection.corners.forEach(function(edge){
			edge.left().class["unexplored"] = true;
			edge.left().class["pointed"] = pointed;
		});
		view.clearSelection();
		view.updateLayers();
	}

}

function createLoopInFace(face)
{
	var corners = face.edges.slice();
	corners.forEach(function(edge){
		var loopedge = planarmap.insertEdgeNextTo(edge);
		loopedge.class["loopedge"] = true;
		loopedge.layout["relSpringLength"] = 0.05;
		loopedge.layout["relSpringCoupling"] = 8.0;
	});
	corners.forEach(function(edge){
		planarmap.insertDiagonal(edge.left(),[edge.prev(),edge.next(2)]);
		edge.left().class["loopface"] = true;
	});

}

function createLoop(degree)
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 1 &&
		selection.edges.length == 0 )
	{
		addStateToUndoHistory();
		var corner = selection.corners[0];
		var face = corner.left();
		createFace(degree);
		
		setTimeout(function(){
			createLoopInFace(corner.left());
			copyAttributes(face,corner.prev(2).right());
			view.updateLayers();
			view.updatePositions();	
		},200);
	}
}

function createLoop2(degree)
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 1 &&
		selection.edges.length == 0 )
	{
		
		addStateToUndoHistory();
		var corners = [selection.corners[0], selection.corners[0].next()];
		view.clearSelection();
		var comment = {};
		if( corners[0].left().layout.outer )
		{
			comment["outer"] = corners[0].isEqual(corners[1]) ? "right" : "left";
		}
		var newedges = [
			planarmap.insertDiagonal(corners[0].left(),
				[corners[0],corners[1]],comment)
		];
		copyAttributes(corners[0].edge,newedges[0]);
		copyAttributes(corners[0].right(),corners[0].left());
		
		while( newedges.length + 1 < degree )
		{
			var longestedge;
			var longestlength = 0.0;
			newedges.forEach(function(edge){
				var length = CMap.edgeLength(edge);
				if( length > longestlength )
				{
					longestlength = length;
					longestedge = edge;
				}
			});
			planarmap.splitEdge(longestedge.getOriented());
			copyAttributes(longestedge,longestedge.getOriented().next().edge);
			copyAttributes(longestedge.start,longestedge.end);
			newedges.push( longestedge.getOriented().next().edge );
			var loopedge = planarmap.insertEdgeNextTo(longestedge.getOriented(true));
			loopedge.class["loopedge"] = true;
			loopedge.layout["relSpringLength"] = 0.1;
			loopedge.layout["relSpringCoupling"] = 5.0;
		}
		loopedge = planarmap.insertEdgeNextTo(corners[0].next());
		loopedge.class["loopedge"] = true;
		loopedge.layout["relSpringLength"] = 0.1;
		loopedge.layout["relSpringCoupling"] = 5.0;
		loopedge = planarmap.insertEdgeNextTo(corners[0]);
		loopedge.class["loopedge"] = true;
		loopedge.layout["relSpringLength"] = 0.1;
		loopedge.layout["relSpringCoupling"] = 5.0;
		
		var corner = corners[0].prev();
		for(var i=0;i<degree;i++)
		{
			planarmap.insertDiagonal(corner.left(),[corner,corner.prev(3)]);
			corner = corner.prev();
			corner.right().class["loopface"] = true;
		}
		
		view.updateLayers();
		view.updatePositions();		
	}
}

function startContractEdge()
{
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 0 &&
		selection.edges.length == 1 )
	{
		var edge = selection.edges[0];
		
		// make sure it's not a loop
		if( edge.start != edge.end )
		{
			addStateToUndoHistory();
			view.clearSelection();
			// use force to contract edge a bit
			edge.layout["relSpringLength"] = 0.05;
			edge.layout["relSpringCoupling"] = 8.0;
			force.resume();
			
			// then perform contraction after delay
			setTimeout(function(){
				contractEdge(edge.getOriented());
			},400);
		}
	}
}

function contractEdge(orientededge)
{
	var contractleft = true;
	while( !orientededge.isReverse( orientededge.prev() ) )
	{
		// reroute edges alternatingly on the left and the right to
		// avoid too much twisting/torque
		if( contractleft )
		{
			var nextedge = orientededge.prev();
			var comment = {};
			if( nextedge.left().layout.outer )
			{
				if( orientededge.next().isEqual(nextedge) )
				{
					// by convention when a loop is inserted the 
					// degree-1 face is on its right, and this one 
					// should be the outer face
					comment["outer"] = "right";
				} else
				{
					comment["outer"] = "left";
				}
			}
			var newedge = planarmap.insertDiagonal(nextedge.left(),
				[nextedge,orientededge.next()],comment);
			copyAttributes(nextedge.edge,newedge);
			transferMarker(nextedge,newedge.getOriented());
			copyAttributes(newedge.left,newedge.right);
			copyAttributes(nextedge.right(),nextedge.left());
			planarmap.removeEdge(nextedge.edge);
		} else
		{
			var nextedge = orientededge.reverse().next();
			var comment = {};
			if( nextedge.left().layout.outer )
			{
				comment["outer"] = "right";
			}
			var newedge = planarmap.insertDiagonal(nextedge.left(),
				[nextedge.next(),nextedge.prev()],comment);
			copyAttributes(newedge.left,newedge.right);
			copyAttributes(nextedge.edge,newedge);
			transferMarker(nextedge,newedge.getOriented(true));
			copyAttributes(nextedge.right(),newedge.left);
			planarmap.removeEdge(nextedge.edge);	
		}
		contractleft = !contractleft;
	}
	planarmap.removeEdge(orientededge.edge);
		
	view.updateLayers();
	view.updatePositions();		
}

function filterInPlace(a, condition) {
  var i = 0, j = 0;

  while (i < a.length) {
    const val = a[i];
    if (condition(val, i, a)) a[j++] = val;
    i++;
  }

  a.length = j;
  return a;
}

function transferMarker(fromEdge, toEdge)
{
	if( fromEdge.edge.attr.marker )
	{
		toEdge.edge.attr.marker = toEdge.edge.attr.marker || {};
		if( fromEdge.edge.attr.marker.start &&
			fromEdge.edge.attr.marker.start != "" )
		{
			toEdge.edge.attr.marker[ 
				fromEdge.reversed == toEdge.reversed ? "start" : "end" ]
				= fromEdge.edge.attr.marker.start;
		}
		if( fromEdge.edge.attr.marker.end &&
			fromEdge.edge.attr.marker.end != "" )
		{
			toEdge.edge.attr.marker[ 
				fromEdge.reversed == toEdge.reversed ? "end" : "start" ]
				= fromEdge.edge.attr.marker.end;
		}
	}
}

function startGlueEdges()
{
	var selection = view.getSelection();
	var edgepairs = [];
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 2 &&
		selection.edges.length == 0 )
	{
		edgepairs.push([selection.corners[0],selection.corners[1]]);
	}
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 1 &&
		selection.edges.length == 0 )
	{
		edgepairs.push([selection.corners[0],selection.corners[0].prev()]);
	}				
	if( selection.edges.length == 2 )
	{
		edgepairs.push([selection.edges[0].getOriented(),selection.edges[1].getOriented()]);
		edgepairs.push([selection.edges[0].getOriented(true),selection.edges[1].getOriented()]);		
		edgepairs.push([selection.edges[0].getOriented(),selection.edges[1].getOriented(true)]);
		edgepairs.push([selection.edges[0].getOriented(true),selection.edges[1].getOriented(true)]);
	}				
	if( selection.faces.length == 1 && selection.edges.length == 2 )
	{
		filterInPlace(edgepairs,function(p){ return p[0].left() == selection.faces[0]; });
	}	
	if( selection.corners.length >= 1 && selection.edges.length == 2 )
	{
		filterInPlace(edgepairs,function(p){ return p[0].left() == selection.corners[0].left(); });
	}
	filterInPlace(edgepairs,function(p){ 
		return (p[0].left() == p[1].left())
			&& !p[0].isReverse(p[1])
			&& p[0] != p[1]
			&& (p[0].start() != p[1].end() || p[0].prev().isEqual(p[1]))
			&& (p[1].start() != p[0].end() || p[1].prev().isEqual(p[0]))
			&& (!p[0].left().layout.outer || p[0].left().edges.length > 2); 
	});
	if( edgepairs.length == 1 )
	{
		addStateToUndoHistory();
		view.clearSelection();
		var edges = edgepairs[0];
		var comment = {};
		if( edges[0].left().layout.outer )
		{
			edges[0].left().class["hole"] = true;
			if( edges[0].next().isEqual(edges[1]) )
			{
				comment["outer"] = "left";
			} else if( edges[1].next().isEqual(edges[0]) )
			{
				comment["outer"] = "right";
			} else
			{
				// here we need to do something extra to decide
				comment["outer"] = "left";
			}
		}
		if( !edges[0].next().isEqual(edges[1]) )
		{
			var tempedge0 = planarmap.insertDiagonal(edges[0].left(),
				[edges[0].next(),edges[1]],comment);
			copyAttributes(tempedge0.left,tempedge0.right);
			tempedge0.class["contract"] = true;
			tempedge0.layout["relSpringLength"] = 0.05;
			tempedge0.layout["relSpringCoupling"] = 12.0;
		}
		if( !edges[1].next().isEqual(edges[0]) )
		{
			var tempedge1 = planarmap.insertDiagonal(edges[1].left(),
				[edges[0],edges[1].next()],comment);
			copyAttributes(tempedge1.left,tempedge1.right);
			tempedge1.class["contract"] = true;
			tempedge1.layout["relSpringLength"] = 0.05;
			tempedge1.layout["relSpringCoupling"] = 12.0;
		}
		view.updateLayers();
		view.updatePositions();	
		force.resume();
	
		// then perform contraction after delay
		setTimeout(function(){
			copyAttributes(edges[1].right(),edges[1].left());
			transferMarker(edges[1],edges[0].reverse());
			planarmap.removeEdge(edges[1].edge);
			if( tempedge0 )
			{
				contractEdge(tempedge0.getOriented());
			}
			if( tempedge1 )
			{
				contractEdge(tempedge1.getOriented());
			}
			//planarmap.removeEdge(edges[0].edge);
			//console.assert( planarmap.checkIncidence());
			view.updateLayers();
			view.updatePositions();	
		},600);
		
	}		
}

function randomQuadStep(l,type)
{
	var uniform = Math.random();
	
	if( type === "infinite" )
	{
		uniform -= (2.0 / 3) * (1 + 1.0 / (2*l) );
		if( uniform <= 0.0 )
		{
			return l+1;
		}
		var nextprob = -1.0;
		for( var k=1;k<l-1;k++ )
		{
			nextprob *= (2*k-3)/(k+1.0);
			nextprob *= (l-k)/(2*(l-k)+1.0);
			uniform -= nextprob;
			if( uniform <= 0.0 )
			{
				return l-k;
			}
		}
		return 1;
	} else if( type === "unpointed" )
	{
		uniform -= (1.0+2*l)/(3.0+l)/3;
		if( uniform <= 0.0 )
		{
			return l+1;
		}
		var nextprob = -0.5;
		for( var k=1;k<l;k++ )
		{
			nextprob *= (2*k-3)/(k+1.0);
			nextprob *= (l-k+3)/(2*(l-k)+1.0);
			uniform -= nextprob;
			if( uniform <= 0.0 )
			{
				return l-k;
			}
		}
		return 0;
	} else if( type === "pointed" )
	{
		uniform -= (1.0+2*l)/(1.0+l)/3;
		if( uniform <= 0.0 )
		{
			return l+1;
		}
		var nextprob = -1.0;
		for( var k=1;k<l;k++ )
		{
			nextprob *= (2*k-3)/(k+1.0);
			nextprob *= (l-k+1)/(2*(l-k)+1.0);
			uniform -= nextprob;
			if( uniform <= 0.0 )
			{
				return l-k;
			}
		}
		return 0;
	}
}

function startPeelStep()
{
	var peeledge;
	var selection = view.getSelection();
	if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 0 &&
		selection.edges.length == 0 )
	{
		var unexploredfaces = planarmap.faces().array().filter(function(f){
			return !f.hasOwnProperty("unexplored") && f.class["unexplored"];
		});
		if( unexploredfaces.length == 0 )
		{
			var peelface = planarmap.outerface();
		} else
		{
			peelface = getRandomElement(unexploredfaces);
		}
		peeledge = getRandomElement(peelface.edges);
	} else if( selection.faces.length == 1 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 0 &&
		selection.edges.length == 0 )
	{
		peeledge = getRandomElement(selection.faces[0].edges);
	} else if( selection.faces.length == 0 &&
		selection.nodes.length == 0 &&
		selection.corners.length == 1 &&
		selection.edges.length == 0 )
	{
		peeledge = selection.corners[0];
	} else
	{
		return;
	}
	if( peeledge.left().edges.length % 2 != 0 )
	{
		// only even degree holes for now
		return;
	}
	view.clearSelection();
	
	var curperim = peeledge.left().edges.length;
	var type = peeledge.left().layout.outer ? "infinite" : "unpointed";
	if( peeledge.left().class["pointed"] ) type = "pointed";
	var nextperim = 2 * randomQuadStep(curperim/2, type);
	
	if( nextperim >= curperim )
	{
		view.addToSelection(peeledge);
		createFace(nextperim - curperim + 2);
	} else if( nextperim <= curperim - 2 )
	{
		if( Math.random() < 0.5 )
		{
			// to the left
			var glueedge = peeledge.prev( curperim - nextperim - 1);
			view.addToSelection( glueedge );
			view.addToSelection( peeledge );
			startGlueEdges();
			
			if( type == "pointed" )
			{
				peeledge.left().class["pointed"] = false;
				if( nextperim > 0 )
				{
					peeledge.next().right().class["pointed"] = true;
				} else
				{
					peeledge.end().class["pointed"] = true;
				}
				if( nextperim < curperim - 2 )
				{
					peeledge.prev().right().class["pointed"] = false;
				}
			}
		} else
		{
			// to the right
			var glueedge = peeledge.next( curperim - nextperim - 1);
			view.addToSelection( peeledge );
			view.addToSelection( glueedge );
			startGlueEdges();	

			if( type == "pointed" )
			{
				peeledge.left().class["pointed"] = false;	
				if( nextperim > 0 )
				{
					peeledge.prev().right().class["pointed"] = true;
				} else
				{
					peeledge.start().class["pointed"] = true;
				}
				if( nextperim < curperim - 2 )
				{
					peeledge.next().right().class["pointed"] = false;
				}
			}
		}
	}
}
