var CMap = CMap || {};

function getRandomInt(min,max)
{
	return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getRandomElement(items)
{
	return items[Math.floor(Math.random()*items.length)];
}

CMap.randomExcursion = function(numberSteps)
{
	var walk = [0];
	for(var p=numberSteps,q=numberSteps;p>0||q>0;)
	{
		if( getRandomInt(0,(q+p)*(q-p+1)-1) < (q+1)*(q-p) )
		{
			q--;
		} else
		{
			p--;
		}
		walk.push(q-p);
	}
	return walk;
}

CMap.graphDistance = function(planarmap,startNode,label){
	"use strict";
	label = defaultFor(label,"distance");
	planarmap.nodes().forEach(function(node){
		node.attr[label] = -1;
	});
	startNode.attr[label] = 0;
	var queue = [startNode];
	while( queue.length > 0 )
	{
		var curNode = queue[0];
		queue.shift();
		curNode.edges.forEach(function(edge){
			if( edge.end().attr[label] == -1 )
			{
				edge.end().attr[label] = 1+curNode.attr[label];
				queue.push(edge.end());
			}			
		});
	}
}
CMap.dualGraphDistance = function(planarmap,startFace,label){
	"use strict";
	label = defaultFor(label,"distance");
	planarmap.faces().forEach(function(face){
		face.attr[label] = -1;
	});
	startFace.attr[label] = 0;
	var queue = [startFace];
	while( queue.length > 0 )
	{
		var curFace = queue[0];
		queue.shift();
		curFace.edges.forEach(function(edge){
			if( edge.right().attr[label] == -1 )
			{
				edge.right().attr[label] = 1+curFace.attr[label];
				queue.push(edge.right());
			}			
		});
	}
}

CMap.steppedAlgorithm = function(){
	"use strict";
	this.steps = [];
	this.index = 0;
}
// Run all the remaining steps. afterStep (optional) is called after each
// of them, e.g. to let the force layout relax:
//     algorithm.runAll(function(){ force.relax(3); })
CMap.steppedAlgorithm.prototype.runAll = function(afterStep){
	while( !this.done() )
	{
		this.runNext();
		if( afterStep )
		{
			afterStep();
		}
	}
}
// Same as runAll, but gives control back to the browser between two steps,
// so that the page stays responsive and the construction is visible.
// onDone (optional) is called once the last step has run, and delay
// (optional) is the time between two steps, in milliseconds.
CMap.steppedAlgorithm.prototype.runAsync = function(afterStep,onDone,delay){
	var algorithm = this;
	delay = defaultFor(delay,0);
	function next()
	{
		if( algorithm.done() )
		{
			if( onDone )
			{
				onDone();
			}
			return;
		}
		algorithm.runNext();
		if( afterStep )
		{
			afterStep();
		}
		setTimeout(next,delay);
	}
	setTimeout(next,0);
}
CMap.steppedAlgorithm.prototype.runNext = function(){
	var repeat = this.steps[this.index].call(this);
	if( repeat === undefined || repeat === false )
	{
		this.index++;
	}
	return this.index >= this.steps.length;
}
CMap.steppedAlgorithm.prototype.done = function(){
	return this.index >= this.steps.length;
}
CMap.steppedAlgorithm.prototype.push = function(fun){
	this.steps.push(fun);
}

CMap.SchaefferBijection = function(planarmap,label){
	"use strict";
	if( !planarmap.faces().every(function(face){
		return face.edges.length == 4;
	}) ) {
		throw "Planar map is not a quadrangulation";
	}
	if( !planarmap.edges().every(function(edge){
		return isFinite(edge.start.attr[label]) && isFinite(edge.end.attr[label])
			&& Math.abs(edge.start.attr[label]-edge.end.attr[label]) == 1;
	}) ){
		throw "Improper labeling";
	}

	var algorithm = new CMap.steppedAlgorithm();
	algorithm.label = label;
	algorithm.planarmap = planarmap;
	planarmap.edges().forEach(function(edge){
		edge.attr.bijectionstatus = "old";
	});
	
	planarmap.faces().forEach(function(face){
		var algo = algorithm;
		var labels = face.edges.map(function(edge){
			return edge.start().attr[algo.label];
		});
		var max = labels[0],
			min = labels[0],
			maxpos = 0,
			minpos = 0;
		labels.forEach(function(x,i){
			if( x < min ) { min = x; minpos = i; }
			if( x > max ) { max = x; maxpos = i; }
		});
		
		if( max == min + 1 ){
			// confluent face -> insert diagonal
			algorithm.push(function(){
				var diagonal = this.planarmap.insertDiagonal(face,
					[maxpos,(maxpos+2)%4]);
				diagonal.attr.bijectionstatus = "new";
			})
		} else
		{
			// simple face -> add edge parallel to increasing edge
			algorithm.push(function(){
				var diagonal = this.planarmap.insertDiagonal(face,
					[(maxpos+3)%4,maxpos]);
				diagonal.attr.bijectionstatus = "new";
			})		
		}
		
	});
	

	planarmap.edges().forEach(function(edge){
		algorithm.push(function(){
			this.planarmap.removeEdge(edge);
		})
	});
	
	return algorithm;
}

// Tutte's bijection, from a quadrangulation to the general map whose
// quadrangulation it is: one diagonal is drawn in each face, between its two
// corners with an even label, then the edges of the quadrangulation are
// removed. The labels must change by one along each edge (e.g. distances to
// a vertex): the vertices with an even label are the vertices of the new
// map, those with an odd label become its faces. If no label is given,
// distances to an arbitrary vertex are computed and stored in "quadDistance".
CMap.dequadrangulation = function(planarmap,label){
	"use strict";
	if( !planarmap.faces().every(function(face){
		return face.edges.length == 4;
	}) ) {
		throw "Planar map is not a quadrangulation";
	}
	if( label === undefined )
	{
		label = "quadDistance";
		CMap.graphDistance(planarmap,planarmap.nodes().array()[0],label);
	}
	if( !planarmap.edges().every(function(edge){
		return isFinite(edge.start.attr[label]) && isFinite(edge.end.attr[label])
			&& Math.abs(edge.start.attr[label]-edge.end.attr[label]) == 1;
	}) ){
		throw "Improper labeling";
	}

	var algorithm = new CMap.steppedAlgorithm();
	algorithm.label = label;
	algorithm.planarmap = planarmap;
	planarmap.edges().forEach(function(edge){
		edge.attr.bijectionstatus = "old";
	});
	
	planarmap.faces().forEach(function(face){
		// corners 0 and 2 have labels of the same parity, as do 1 and 3
		var first = face.edges[0].start().attr[label] % 2 == 0 ? 0 : 1;
		algorithm.push(function(){
			var diagonal = this.planarmap.insertDiagonal(face,[first,first+2]);
			diagonal.attr.bijectionstatus = "new";
		});
	});
	
	planarmap.edges().forEach(function(edge){
		algorithm.push(function(){
			this.planarmap.removeEdge(edge);
		})
	});
	
	return algorithm;
}

CMap.inverseSchaefferBijection = function(planarmap,label){
	"use strict";
	if( !planarmap.edges().every(function(edge){
		return isFinite(edge.start.attr[label]) && isFinite(edge.end.attr[label])
			&& Math.abs(edge.start.attr[label]-edge.end.attr[label]) <= 1;
	}) ){
		throw "Improper labeling";
	}

	var algorithm = new CMap.steppedAlgorithm();
	algorithm.label = label;
	algorithm.planarmap = planarmap;
	planarmap.edges().forEach(function(edge){
		edge.attr.bijectionstatus = "old";
	});
	
	planarmap.faces().forEach(function(face){
		var algo = algorithm;
		var min = "-inf", minEdge;
		face.edges.forEach(function(edge){
			if( min === "-inf" || edge.start().attr[algo.label] < min )
			{
				min = edge.start().attr[algo.label];
				minEdge = edge;
			}
		});
		algorithm.push(function(){
			var newnode = this.planarmap.insertEdgeNextTo(minEdge).end;
			newnode.attr[this.label] = min - 1;
			newnode.edges[0].edge.attr.bijectionstatus = "new";
		});
		face.edges.forEach(function(edge){
			if( edge != minEdge ){
				algorithm.push(function(){
					var targetEdge = edge;
					while( targetEdge.start().attr[this.label] != 
						edge.start().attr[this.label] - 1 ){
						targetEdge = targetEdge.next();
					}
					var diagonal = this.planarmap.insertDiagonal(edge.left(),
						[edge,targetEdge]);
					diagonal.attr.bijectionstatus = "new";
				});
			}	
		});
	});

	planarmap.edges().forEach(function(edge){
		algorithm.push(function(){
			this.planarmap.removeEdge(edge);
		})
	});
	
	return algorithm;
}

// Grow a uniform random plane tree at the end of the oriented edge rootEdge.
// By default a tree with numEdges edges is hung on the end of rootEdge, in
// the corner on its left. If includeRootEdge is true, rootEdge is instead
// the first edge of the tree and numEdges-1 edges are added: starting from a
// map made of a single edge, the result is then a uniform random rooted
// plane tree with numEdges edges. (Hanging a uniform tree with numEdges-1
// edges on that edge is not the same thing: the start of rootEdge is then
// always a leaf, which favours the trees with many leaves.)
CMap.growRandomTree = function(planarmap,rootEdge,numEdges,includeRootEdge){
	"use strict";
	includeRootEdge = defaultFor(includeRootEdge,false);
	var algorithm = new CMap.steppedAlgorithm();
	algorithm.planarmap = planarmap;
	algorithm.curEdge = rootEdge;
	algorithm.walk = CMap.randomExcursion(numEdges);
	// For each up step of the walk, i.e. each new node, the number of
	// siblings of that node that will be created later: the number of times
	// the walk comes back to the level of the parent before going below it,
	// not counting the return that closes the subtree of the node itself.
	// It is passed to the layout, which keeps room for these siblings.
	var walk = algorithm.walk;
	algorithm.remainingSiblings = walk.map(function(height,i){
		if( i == 0 || walk[i-1] > height )
		{
			return 0;
		}
		var returns = 0;
		for(var j=i+1;j<walk.length && walk[j] >= height-1;j++)
		{
			if( walk[j] == height-1 )
			{
				returns++;
			}
		}
		return returns-1;
	});
	// With includeRootEdge the first up step of the walk is rootEdge itself.
	algorithm.walkindex = includeRootEdge ? 2 : 1;
	for(var i = includeRootEdge ? 1 : 0;i<numEdges;i++)
	{
		algorithm.push(function(){
			while( this.walk[this.walkindex] < this.walk[this.walkindex-1] )
			{
				this.curEdge = this.curEdge.next();
				this.walkindex++;
			}
			this.curEdge = this.planarmap.insertEdgeNextTo(
				this.curEdge.next(),
				this.remainingSiblings[this.walkindex]).getOriented();
			this.walkindex++;
		});
	}
	return algorithm;
}

CMap.randomTreeLabeling = function(planarmap,label){
	"use strict";
	var increment = {};
	planarmap.edges().forEach(function(e){
		increment[e.uid] = randomElement([-1,0,1]);
	});
	planarmap.nodes().forEach(function(node){
		node.attr[label] = "unset";
	});
	var startNode = planarmap.nodes().random();
	startNode.attr[label] = 0;
	var queue = [startNode];
	while( queue.length > 0 )
	{
		var curNode = queue[0];
		queue.shift();
		curNode.edges.forEach(function(edge){
			if( edge.end().attr[label] == "unset" )
			{
				edge.end().attr[label] = curNode.attr[label] + increment[edge.edge.uid];
				queue.push(edge.end());
			}			
		});
	}
	var min = 0;
	planarmap.nodes().forEach(function(node){
		if( min > node.attr[label] ) min = node.attr[label];
	});
	planarmap.nodes().forEach(function(node){
		node.attr[label] += 1 - min;
	});
}

// Build a planar map with the required adjacency.
// Arguments:
//  * planarmap: a PlanarMap object assumed to be a single edge map
//  * adjlist: a three-dimensional array with entries
//    adjlist[i][j] = [k,l] meaning that the j'th edge (in ccw order)
//    of the i'th node corresponds to the l'th edge of the k'th node.
//  * startnode (optional): the id of the central node.
//  * outerfacepath (optional): a two-dimensional array representing
//    a path in the dual map from the corner to the left of the first
//    edge of the central node to the 
//    outer face, with entries outerfacepath[p] = [i,j] meaning that
//    the p'th segment of the path crosses the j'th edge of the i'th node
//    coming from the right. 
//  * idlabel (optional): a string representing the label in which 
//    the ids from adjlist will be stored, i.e. the node n corresponding
//    to the i'th entry in adjlist will have n.attr[idlabel] == i.
CMap.buildMapFromAdjacencyList = function(planarmap,adjlist,startnode,
									 outerfacepath,idlabel){
	"use strict";
	var crossinglabel = "crossing";
	idlabel = defaultFor(idlabel,"id");
	startnode = defaultFor(startnode,0);
	var outerfacepathcrossing = adjlist.map(function(a){ 
		return a.map(function(){ return 0; });
	});
	if( outerfacepath !== undefined )
	{
		outerfacepath.forEach(function(p){
			outerfacepathcrossing[p[0]][p[1]] += 1;
			outerfacepathcrossing[ adjlist[p[0]][p[1]][0] ]
				[ adjlist[p[0]][p[1]][1] ] -= 1;
		});
	}

	var labeltonode = adjlist.map(function(){return 0;});	
	var startEdge = planarmap.edges().random().getOriented();
	labeltonode[startnode] = startEdge.start();
	startEdge.start().attr[idlabel] = startnode;

	var adjtoedge = adjlist.map(function(a){
		return a.map(function(){ return 0; });
	});
	var entrydir = adjlist.map(function(){return 0;});
	var queue = [startnode];

	function processEdge(i,j,edge)
	{
		adjtoedge[i][j] = edge.getOriented();
		adjtoedge[adjlist[i][j][0]][adjlist[i][j][1]] = edge.getOriented(true);
		edge.attr[crossinglabel] = outerfacepathcrossing[i][j];
	}

	if( adjlist[startnode][0][0] == startnode )
	{
		// have to replace the single edge map by a single loop
		var loopedge = planarmap.insertDiagonal(startEdge.left(),
			[startEdge,startEdge]);
		planarmap.removeEdge(startEdge);
		startEdge = loopedge.getOriented();
		processEdge(startnode,0,loopedge);
	} else
	{
		var firstnbr = adjlist[startnode][0][0];
		labeltonode[firstnbr] = startEdge.end();
		startEdge.end().attr[idlabel] = firstnbr;
		processEdge(startnode,0,startEdge.edge);
		queue.push(firstnbr);
		entrydir[firstnbr] = adjlist[startnode][0][1];
	}
	
	var algorithm = new CMap.steppedAlgorithm();
	
	var edgetotherightofcurdir = startEdge;
	var currentdirection = 0;
	function nextDirection() {
		while( queue.length > 0 )
		{
			do {
				if( currentdirection !== entrydir[queue[0]] )
				{
					edgetotherightofcurdir = edgetotherightofcurdir.prev()
						.reverse();
				}
				currentdirection = (currentdirection+1)
					% adjlist[queue[0]].length;
				if( adjtoedge[queue[0]][currentdirection] === 0 )
					return true;
			} while( currentdirection !== entrydir[queue[0]] );
			queue.shift();
			if( queue.length > 0 )
			{
				currentdirection = entrydir[queue[0]];
				edgetotherightofcurdir = adjtoedge[queue[0]][currentdirection];
			}
		}
		return false;
	}
	
	if( nextDirection() )
	{
		algorithm.push(function(){
			var fromnode = labeltonode[queue[0]];
			var tonodelabel = adjlist[queue[0]][currentdirection][0];
			var newedge;
			if( labeltonode[tonodelabel] === 0 )
			{
				// edge to new node
				newedge = planarmap.insertEdgeNextTo(
					edgetotherightofcurdir);
				labeltonode[tonodelabel] = newedge.end;
				newedge.end.attr[idlabel] = tonodelabel;
				entrydir[tonodelabel] = adjlist[queue[0]][currentdirection][1];
				queue.push(tonodelabel);
			}else
			{
				// edge to existing node
				var tocorner = edgetotherightofcurdir;
				var crossing = 0;
				while( tocorner.start().attr[idlabel] !== tonodelabel )
				{
					tocorner = tocorner.prev();
					crossing -= tocorner.edge.attr[crossinglabel]
						* (tocorner.reversed ? -1 : 1 );
					if( tocorner.isEqual(startEdge) )
						crossing -= 1;
				} 
				var comment = {};
				if( outerfacepath !== undefined 
					&& tocorner.left().layout.outer )
				{
					if( crossing === outerfacepathcrossing[queue[0]][currentdirection] )
					{
						comment.outer = "right";
					} else 
					{
						comment.outer = "left";
					}
				}
				newedge = planarmap.insertDiagonal( tocorner.left(),
					[edgetotherightofcurdir,tocorner],comment);
			}	
			processEdge(queue[0],currentdirection,newedge);
			return nextDirection();
		});
	}
	return algorithm;
}

// Apply facefunction to each face that is enclosed in cw direction
// by the boundary, which is a sequence of oriented edges in planarmap
CMap.applyToDisk = function(planarmap,boundary,facefunction) {
	var visited = {};
	var inboundary = {};
	boundary.forEach(function(e){ inboundary[e.edge.uid] = true; });
	var queue = [];
	boundary.forEach(function(edge){
		if( !boundary.some(function(e){ return e.isReverse(edge); }) )
		{
			var face = edge.right();
			if( !(face.uid in visited) )
			{
				visited[face.uid] = true;
				queue.push(face);
			}
		}
	});
	while( queue.length > 0 )
	{
		var face = queue[0];
		queue.shift();
		facefunction(face);
		face.edges.forEach(function(edge){
			if( !(edge.edge.uid in inboundary) && 
				!(edge.right().uid in visited) )
			{
				visited[edge.right().uid] = true;
				queue.push(edge.right());
			}
		})
	}
} 

// Split every edge, insert new node in every face and connect with edges,
// such that the resulting map corresponds to map + dual map.
CMap.addDualMap = function(planarmap,includeouter,intersectionnodeclass,dualedgeclass,dualnodeclass) {
	includeouter = defaultFor(includeouter,true);
	intersectionnodeclass = defaultFor(intersectionnodeclass,"intersection");
	dualedgeclass = defaultFor(dualedgeclass,"dualedge");
	dualnodeclass = defaultFor(dualnodeclass,"dualnode");
	planarmap.edges().forEach(function(e){
		var node = planarmap.splitEdge(e.getOriented());
		node.class[intersectionnodeclass] = true;
	});	
	planarmap.faces().forEach(function(f){
		if( includeouter || !f.layout.outer ) {
			var curEdge = ( f.edges[0].start().class[intersectionnodeclass] ?
				f.edges[0] : f.edges[1] );
			var lastEdge = curEdge.prev(2);
			var newEdge = planarmap.insertEdgeNextTo(curEdge)
				.getOriented(true);
			newEdge.edge.class[dualedgeclass] = true;
			newEdge.start().class[dualnodeclass] = true;
			
			while( newEdge.next() != lastEdge )
			{
				var nextCorner = newEdge.next(3);
				newEdge = planarmap.insertDiagonal(newEdge.left(),[newEdge,nextCorner])
					.getOriented();
				newEdge.edge.class[dualedgeclass] = true;					
			}
		}
	});
}

// Split every edge, insert new node in every face and connect with edges,
// such that the resulting map corresponds to map + dual map.
CMap.addPartialDualMap = function(planarmap,faces,intersectionnodeclass,dualedgeclass,dualnodeclass) {
	intersectionnodeclass = defaultFor(intersectionnodeclass,"intersection");
	dualedgeclass = defaultFor(dualedgeclass,"dualedge");
	dualnodeclass = defaultFor(dualnodeclass,"dualnode");
	planarmap.edges().forEach(function(e){
		if( faces.indexOf( e.left ) > -1 && faces.indexOf( e.right ) > -1 )
		{
			var node = planarmap.splitEdge(e.getOriented());
			node.class[intersectionnodeclass] = true;
		}
	});	
	planarmap.faces().forEach(function(f){
		if( faces.indexOf(f) > -1 ) {
			var corners = f.edges.filter(function(e){ return e.start().class[intersectionnodeclass]; });
			var newEdge = null;
			corners.forEach(function(c){ 
				if(!newEdge) {
					newEdge = planarmap.insertEdgeNextTo(c)
						.getOriented(true);
					newEdge.start().class[dualnodeclass] = true;
				} else {
					newEdge = planarmap.insertDiagonal(newEdge.left(),[newEdge,c])
						.getOriented();
				}	
				newEdge.edge.class[dualedgeclass] = true;
			});
		}
	});
}

/*
	Slices.

	Take a planar map with a marked edge (the base) and a marked node (the
	apex), and call B the end of the base which is furthest from the apex
	and C the other one. Cutting the map along the leftmost geodesic that
	goes from B to the apex and starts with the base opens it into a slice:
	a map with one new face, whose contour is the base, a copy of the
	geodesic from C to the apex (the "red" boundary, which is the only
	geodesic from C to the apex inside the slice) and a geodesic from B to
	the apex (the "blue" boundary, made of the original edges and of a copy
	of the base).

	When both ends of the base are at the same distance from the apex, the
	map is cut along the two leftmost geodesics that start with the base in
	either direction and end at the apex, up to the point where they merge,
	and then along their common part.
*/

// Leftmost geodesic from a node to the node where the given label, which
// must be the graph distance to that node, vanishes. "incoming" is an
// oriented edge ending at the starting node, with respect to which leftmost
// is understood: at each node the path takes the first edge that decreases
// the label, turning clockwise from the edge it arrived by (node.edges is in
// counterclockwise order). Returns the oriented edges of the path.
CMap.leftmostGeodesic = function(node,incoming,label){
	"use strict";
	var path = [];
	while( node.attr[label] > 0 )
	{
		var index = node.edgeIndex(incoming.reverse());
		var numEdges = node.edges.length;
		var next = null;
		for(var i=0;i<numEdges && next === null;i++)
		{
			var candidate = node.edges[(index-i+numEdges)%numEdges];
			if( candidate.end().attr[label] < node.attr[label] )
			{
				next = candidate;
			}
		}
		if( next === null )
		{
			throw "leftmostGeodesic: the label is not a distance";
		}
		path.push(next);
		node = next.end();
		incoming = next;
	}
	return path;
}

// Mark the slice with the given base edge and apex node, and return a
// stepped algorithm that opens it (see above); nothing is cut until its
// steps are run. Marking means: the distance of each node to the apex is
// stored in node.attr[algorithm.distanceLabel], the apex and the base get
// the classes "sliceapex" and "slicebase", and the edges of the cut get the
// class "blueboundary". When the slice is opened, their copies get the class
// "redboundary". These class names can be changed through the optional
// argument classes = {blue: ..., red: ..., base: ..., apex: ...}.
// Once all the steps have run, algorithm.sliceFace() is the new face (null
// if nothing was cut, which happens when the base is a loop at the apex).
CMap.slice = function(planarmap,baseEdge,apexNode,classes){
	"use strict";
	classes = defaultFor(classes,{});
	var blueClass = defaultFor(classes.blue,"blueboundary"),
		redClass = defaultFor(classes.red,"redboundary"),
		baseClass = defaultFor(classes.base,"slicebase"),
		apexClass = defaultFor(classes.apex,"sliceapex");
	var label = "distancefrom" + apexClass;

	var algorithm = new CMap.steppedAlgorithm();
	algorithm.planarmap = planarmap;
	algorithm.distanceLabel = label;

	// Double an edge of the cut: the copy is drawn on its left.
	function pushDouble(oredge)
	{
		algorithm.push(function(){
			var copy = this.planarmap.insertDiagonal(oredge.left(),
				[oredge,oredge.next()]);
			copy.class[redClass] = true;
		});
	}
	// Merge the faces on the left of two oriented edges that start at the
	// same node, by splitting that node between them: the two halves of
	// the cut that meet there become one.
	function pushFuse(getCorners)
	{
		algorithm.push(function(){
			var corners = getCorners();
			var newEdge = this.planarmap.splitVertex(corners);
			// the two copies of the node look the same
			var from = newEdge.start, to = newEdge.end;
			for(var key in from.class)
			{
				if( from.class.hasOwnProperty(key) )
				{
					to.class[key] = from.class[key];
				}
			}
			for(var key in from.attr)
			{
				if( from.attr.hasOwnProperty(key) && key != "style"
					&& key != "selected" )
				{
					to.attr[key] = from.attr[key];
				}
			}
			if( from.attr.style )
			{
				to.attr.style = {};
				for(var key in from.attr.style)
				{
					to.attr.style[key] = from.attr.style[key];
				}
			}
			this.planarmap.removeEdge(newEdge);
		});
	}
	// Cut along a path: double each of its edges, then merge the faces
	// between consecutive edges and their copies.
	function pushCut(path)
	{
		path.forEach(pushDouble);
		path.slice(1).forEach(function(oredge,i){
			pushFuse(function(){
				return [path[i].next(),oredge];
			});
		});
	}

	CMap.graphDistance(planarmap,apexNode,label);
	var distB = baseEdge.start.attr[label],
		distC = baseEdge.end.attr[label];
	function markBlue(oredge)
	{
		oredge.edge.class[blueClass] = true;
	}
	if( distB != distC )
	{
		// The base, oriented towards the apex, and the rest of the
		// leftmost geodesic that starts with it.
		var base = baseEdge.getOriented(distB < distC);
		var path = CMap.leftmostGeodesic(base.end(),base,label);
		path.forEach(markBlue);
		// The copy of the base is drawn on its right: the base itself
		// stays attached to the copies of the edges of the path.
		algorithm.push(function(){
			var copy = this.planarmap.insertDiagonal(base.right(),
				[base.reverse(),base.reverse().next()]);
			copy.class[blueClass] = true;
		});
		pushCut(path);
		if( path.length > 0 )
		{
			pushFuse(function(){
				return [base.reverse(),path[0]];
			});
		}
		// Otherwise the apex is an end of the base: the slice has depth
		// one, and its new face lies between the base and its copy.
		algorithm.sliceFace = function(){
			return base.right();
		};
	} else
	{
		var pathB = CMap.leftmostGeodesic(baseEdge.start,
			baseEdge.getOriented(true),label);
		var pathC = CMap.leftmostGeodesic(baseEdge.end,
			baseEdge.getOriented(false),label);
		pathB.forEach(markBlue);
		pathC.forEach(markBlue);
		// Part of the two paths after they have merged. When the base is
		// a loop the two paths are the same, and all of it is common.
		var common = [];
		while( pathB.length > 0
			&& pathB[pathB.length-1].isEqual(pathC[pathC.length-1]) )
		{
			common.unshift(pathB.pop());
			pathC.pop();
		}
		pushCut(pathB);
		pushCut(pathC);
		pushCut(common);
		// the two corners, at the node where the paths merge, of the faces
		// opened by the two cuts
		var ends;
		if( pathB.length > 0 )
		{
			pushFuse(function(){
				ends = [pathB[pathB.length-1].next(),
					pathC[pathC.length-1].next()];
				return ends;
			});
			if( common.length > 0 )
			{
				pushFuse(function(){
					// that node has just been split: take the corner
					// which is on the side of the common part
					var end = ends[0].start() == common[0].start() ?
						ends[0] : ends[1];
					return [end,common[0]];
				});
			}
		}
		algorithm.sliceFace = function(){
			if( pathB.length > 0 )
			{
				return ends[0].left();
			}
			// The base is a loop: the only cut is along the common path,
			// and there is none if the loop is attached to the apex.
			return common.length > 0 ? common[0].left() : null;
		};
	}
	apexNode.class[apexClass] = true;
	baseEdge.class[baseClass] = true;
	return algorithm;
}
