var CMap = CMap || {};

/*
	Slices from proximity profiles (first draft).

	A slice of a bipartite map (no other constraint: this is the case b = 0
	of the decomposition of 2b-irreducible slices) decomposes recursively.
	Let f be the inner face on the left of the base BC, of degree 2m, and
	V_0 = B, V_1, ..., V_{2m-1} = C its corners, clockwise from B to C. The
	proximity of V_j is d(A,B) - d(A,V_j), with A the apex; it goes from 0
	to 1 in 2m-1 steps +1 or -1, which is the proximity profile of f.
	Cutting along the leftmost geodesics from the V_j to the apex leaves,
	for each step, a slice with base V_{j-1}V_j:
	 - a down step is a trivial slice (the edge itself)            "d"
	 - an up step is either the empty slice                        "e"
	   or a slice with at least one face, decomposed in turn       "a"
	A slice is thus a plane tree of faces. Here such a tree is an object
		{ root: index, faces: [ { m: half-degree,
		                          word: array of 2m-1 letters "d", "e", "a",
		                          children: array of 2m-1 face indices,
		                                    null where the letter is not "a" } ] }
	The slice has no vertex of degree one ("tight") if and only if no word
	contains "d" immediately followed by "e".

	CMap.randomSliceTree    samples such a tree for given face degrees
	CMap.sliceFromProfiles  glues the faces into the slice (abstract map)
	CMap.drawAbstractMap    draws an abstract map, as a stepped algorithm
	CMap.sliceProfiles      decomposes a slice drawn in a PlanarMap
*/

// Uniform random tree of faces with profiles, for labelled faces of
// half-degrees halfDegrees[0], halfDegrees[1], ... (face i has degree
// 2*halfDegrees[i]). If tight is true the tree is uniform among those of
// slices without vertex of degree one.
CMap.randomSliceTree = function(halfDegrees,tight){
	"use strict";
	var n = halfDegrees.length;
	// number of words with the given numbers of letters still to place,
	// knowing whether the previous letter was "d"
	var memo = {};
	function count(nd,ne,na,afterD)
	{
		if( nd + ne + na == 0 )
		{
			return 1;
		}
		var key = [nd,ne,na,afterD ? 1 : 0].join(",");
		if( !(key in memo) )
		{
			var total = 0;
			if( nd > 0 ) total += count(nd-1,ne,na,true);
			if( ne > 0 && !(tight && afterD) ) total += count(nd,ne-1,na,false);
			if( na > 0 ) total += count(nd,ne,na-1,false);
			memo[key] = total;
		}
		return memo[key];
	}
	// weight[i][c]: number of words for face i with c children
	var weight = halfDegrees.map(function(m){
		var w = [];
		for(var c=0;c<=m;c++)
		{
			w.push(count(m-1,m-c,c,false));
		}
		return w;
	});
	// suffix[i][s]: total weight of the choices of numbers of children for
	// the faces i, i+1, ... with s children in total
	var suffix = [];
	suffix[n] = [1];
	for(var i=n-1;i>=0;i--)
	{
		suffix[i] = [];
		for(var s=0;s<n;s++)
		{
			var total = 0;
			for(var c=0;c<weight[i].length && c<=s;c++)
			{
				total += weight[i][c] * (suffix[i+1][s-c] || 0);
			}
			suffix[i][s] = total;
		}
	}
	if( !(suffix[0][n-1] > 0) )
	{
		throw "randomSliceTree: no slice with these face degrees";
	}
	// numbers of children: n-1 in total
	var remaining = n-1;
	var faces = halfDegrees.map(function(m,i){
		var x = Math.random() * suffix[i][remaining];
		var c = 0;
		while( c < weight[i].length-1 && c < remaining )
		{
			x -= weight[i][c] * (suffix[i+1][remaining-c] || 0);
			if( x < 0 ) break;
			c++;
		}
		while( !(weight[i][c] * (suffix[i+1][remaining-c] || 0) > 0) )
		{
			c--; // rounding at the end of the loop
		}
		remaining -= c;
		// a uniform word with that many children
		var nd = m-1, ne = m-c, na = c, afterD = false, word = [];
		while( nd + ne + na > 0 )
		{
			var wd = nd > 0 ? count(nd-1,ne,na,true) : 0;
			var we = ne > 0 && !(tight && afterD) ? count(nd,ne-1,na,false) : 0;
			var wa = na > 0 ? count(nd,ne,na-1,false) : 0;
			var y = Math.random() * (wd+we+wa);
			var letter = y < wd ? "d" : y < wd+we ? "e" : "a";
			if( letter == "a" && wa == 0 ) letter = we > 0 ? "e" : "d"; // rounding
			if( letter == "d" ) { nd--; } else if( letter == "e" ) { ne--; } else { na--; }
			afterD = letter == "d";
			word.push(letter);
		}
		return {m: m, word: word, numChildren: c,
			children: word.map(function(){ return null; })};
	});
	// The faces in a uniform random order are the faces of the tree in
	// depth-first order, up to the unique cyclic shift which makes the
	// sequence of numbers of children that of a tree (cycle lemma).
	var order = faces.map(function(f,i){ return i; });
	for(var i=n-1;i>0;i--)
	{
		var j = Math.floor(Math.random()*(i+1));
		var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
	}
	var height = 0, min = 0, argmin = -1;
	order.forEach(function(f,k){
		height += faces[f].numChildren - 1;
		if( height < min && k < n-1 )
		{
			min = height;
			argmin = k;
		}
	});
	order = order.slice(argmin+1).concat(order.slice(0,argmin+1));
	var stack = [];
	order.forEach(function(f){
		if( stack.length > 0 )
		{
			var parent = stack[stack.length-1];
			var step = parent.slots.shift();
			faces[parent.face].children[step] = f;
			if( parent.slots.length == 0 ) stack.pop();
		}
		var slots = [];
		faces[f].word.forEach(function(letter,step){
			if( letter == "a" ) slots.push(step);
		});
		if( slots.length > 0 ) stack.push({face: f, slots: slots});
	});
	return {root: order[0], faces: faces};
}

// A canonical string for a tree of faces (face labels are ignored unless
// withLabels is true), to compare two trees.
CMap.sliceTreeToString = function(tree,withLabels){
	"use strict";
	function rec(f)
	{
		var face = tree.faces[f];
		return (withLabels ? f + ":" : "") + "(" + face.word.map(function(letter,step){
			return letter == "a" ? rec(face.children[step]) : letter;
		}).join("") + ")";
	}
	return rec(tree.root);
}

// Glue the faces of a tree of faces into a slice. The result is an abstract
// map on darts 0, 1, ...:
//   twin[d]  the opposite dart
//   next[d]  the next dart around the face on the left of d
//   org[d]   the origin of d, a node index between 0 and numNodes-1
//   face[d]  the face on the left of d: an index in tree.faces, or -1 for
//            the outer face
// together with base (the dart of the base from B to C, the slice being on
// its left), apex (a node index), outer (a dart of the outer face) and the
// darts red and blue of the two boundaries, both oriented towards the apex.
CMap.sliceFromProfiles = function(tree){
	"use strict";
	var twin = [], next = [], face = [];
	// Dart first[f]+k is the k-th side of face f counterclockwise, starting
	// with its base; step j of its profile is the side 2m-j, run from V_j
	// to V_{j-1}.
	var first = tree.faces.map(function(f,i){
		var start = next.length;
		for(var k=0;k<2*f.m;k++)
		{
			next.push(start + (k+1)%(2*f.m));
			twin.push(-1);
			face.push(i);
		}
		return start;
	});
	// Contour of the tree of faces, counterclockwise from the base of the
	// root: the sides which are not glued to a child.
	var contour = [];
	function follow(f)
	{
		var m = tree.faces[f].m;
		for(var k=1;k<2*m;k++)
		{
			var step = 2*m-k-1; // index in word
			var letter = tree.faces[f].word[step];
			if( letter == "a" )
			{
				var child = tree.faces[f].children[step];
				twin[first[f]+k] = first[child];
				twin[first[child]] = first[f]+k;
				follow(child);
			} else
			{
				contour.push({dart: first[f]+k, letter: letter});
			}
		}
	}
	follow(tree.root);
	// Each side "e" is glued to the first side "d" which follows it on the
	// contour and is still free (matching of parentheses). The sides "d"
	// left alone come first and form the red boundary, the sides "e" left
	// alone form the blue boundary.
	var open = [], red = [], blue;
	contour.forEach(function(side){
		if( side.letter == "e" )
		{
			open.push(side.dart);
		} else if( open.length > 0 )
		{
			var e = open.pop();
			twin[e] = side.dart;
			twin[side.dart] = e;
		} else
		{
			red.push(side.dart);
		}
	});
	blue = open;
	// outer face: one dart opposite to each free side, clockwise
	var free = [first[tree.root]].concat(red,blue);
	var outerStart = next.length;
	free.forEach(function(d,i){
		twin[d] = outerStart + i;
		twin.push(d);
		next.push(outerStart + (i+free.length-1)%free.length);
		face.push(-1);
	});
	// nodes: the darts with the same origin are d, next[twin[d]], ...
	var org = twin.map(function(){ return -1; });
	var numNodes = 0;
	for(var d=0;d<twin.length;d++)
	{
		if( org[d] < 0 )
		{
			for(var x=d;org[x]<0;x=next[twin[x]])
			{
				org[x] = numNodes;
			}
			numNodes++;
		}
	}
	return {twin: twin, next: next, org: org, face: face, numNodes: numNodes,
		base: first[tree.root], apex: org[blue[0]], outer: outerStart,
		red: red, blue: blue.map(function(d){ return twin[d]; }).reverse(),
		tree: tree, firstDart: first};
}

// Draw an abstract map (twin, next, org as above; no loop) in planarmap,
// which is first reset to a single edge. Returns a stepped algorithm which
// inserts one edge per step: first a spanning tree, then the other edges.
// The face on the left of the dart amap.outer is kept as the outer face.
// Afterwards algorithm.orientedEdge[d] is the oriented edge drawn for the
// dart d and algorithm.node[v] the node drawn for the node index v.
CMap.drawAbstractMap = function(planarmap,amap){
	"use strict";
	var twin = amap.twin, next = amap.next, org = amap.org;
	var algorithm = new CMap.steppedAlgorithm();
	algorithm.planarmap = planarmap;
	algorithm.orientedEdge = [];
	algorithm.node = [];
	var drawn = twin.map(function(){ return false; });
	// faces of the abstract map
	var faceOf = twin.map(function(){ return -1; }), numFaces = 0;
	for(var d=0;d<twin.length;d++)
	{
		if( faceOf[d] < 0 )
		{
			for(var x=d;faceOf[x]<0;x=next[x])
			{
				faceOf[x] = numFaces;
			}
			numFaces++;
		}
	}
	// the drawn dart found first when turning clockwise from d
	function previousDrawn(d)
	{
		var x = next[twin[d]];
		while( !drawn[x] )
		{
			x = next[twin[x]];
		}
		return x;
	}
	// Once d is drawn, is the outer face of the abstract map on its left?
	// It is if it can be reached from the face on the left of d without
	// crossing a drawn edge.
	function outerOnTheLeft(d)
	{
		var seen = {}, queue = [faceOf[d]];
		seen[faceOf[d]] = true;
		while( queue.length > 0 )
		{
			var f = queue.shift();
			if( f == faceOf[amap.outer] )
			{
				return true;
			}
			for(var x=0;x<twin.length;x++)
			{
				if( faceOf[x] == f && !drawn[x] && x != d && x != twin[d]
					&& !seen[faceOf[twin[x]]] )
				{
					seen[faceOf[twin[x]]] = true;
					queue.push(faceOf[twin[x]]);
				}
			}
		}
		return false;
	}
	function record(d,edge)
	{
		algorithm.orientedEdge[d] = edge.getOriented(false);
		algorithm.orientedEdge[twin[d]] = edge.getOriented(true);
		algorithm.node[org[d]] = edge.start;
		algorithm.node[org[twin[d]]] = edge.end;
		drawn[d] = drawn[twin[d]] = true;
	}
	// order of insertion: breadth-first spanning tree, then the rest
	var start = 0;
	if( org[start] == org[twin[start]] )
	{
		throw "drawAbstractMap: loops are not handled";
	}
	var reached = {}, queue = [org[start],org[twin[start]]];
	reached[org[start]] = reached[org[twin[start]]] = true;
	var treeDarts = [], otherDarts = [], used = twin.map(function(){ return false; });
	used[start] = used[twin[start]] = true;
	var dartsAt = [];
	twin.forEach(function(t,d){
		(dartsAt[org[d]] = dartsAt[org[d]] || []).push(d);
	});
	while( queue.length > 0 )
	{
		var v = queue.shift();
		dartsAt[v].forEach(function(d){
			if( !used[d] && !reached[org[twin[d]]] )
			{
				used[d] = used[twin[d]] = true;
				reached[org[twin[d]]] = true;
				queue.push(org[twin[d]]);
				treeDarts.push(d);
			}
		});
	}
	twin.forEach(function(t,d){
		if( !used[d] )
		{
			if( org[d] == org[t] )
			{
				throw "drawAbstractMap: loops are not handled";
			}
			used[d] = used[t] = true;
			otherDarts.push(d);
		}
	});

	algorithm.push(function(){
		this.planarmap.singleEdgeMap();
		record(start,this.planarmap.edges().array()[0]);
	});
	treeDarts.forEach(function(d){
		algorithm.push(function(){
			var corner = this.orientedEdge[previousDrawn(d)];
			record(d,this.planarmap.insertEdgeNextTo(corner));
		});
	});
	otherDarts.forEach(function(d){
		algorithm.push(function(){
			var corner1 = this.orientedEdge[previousDrawn(d)];
			var corner2 = this.orientedEdge[previousDrawn(twin[d])];
			if( corner1.left() != corner2.left() )
			{
				throw "drawAbstractMap: the map is not planar";
			}
			record(d,this.planarmap.insertDiagonal(corner1.left(),
				[corner1,corner2],
				{outer: outerOnTheLeft(d) ? "left" : "right"}));
		});
	});
	return algorithm;
}

// Decompose a slice drawn in planarmap into its tree of faces. base is the
// oriented edge of the base from B to C, with the slice on its left, and
// apexNode the apex. In the result each face also has a field "face" (the
// CMap.Face) and a field "corners" (the oriented edges of the face starting
// at V_0, ..., V_{2m-1}).
CMap.sliceProfiles = function(planarmap,base,apexNode){
	"use strict";
	var label = "distancefromsliceapex";
	CMap.graphDistance(planarmap,apexNode,label);
	function dist(node){ return node.attr[label]; }
	var tree = {root: 0, faces: []};
	// Bases of the slice being decomposed and of the slices that contain
	// it: inside a slice, geodesics do not use its base.
	var excluded = [];
	// First edge of the leftmost geodesic from the end of the oriented edge
	// "arriving" to the apex which avoids the excluded edges: the first
	// edge towards the apex, turning clockwise from arriving.
	function firstStep(arriving)
	{
		var node = arriving.end();
		var index = node.edgeIndex(arriving.reverse());
		var numEdges = node.edges.length;
		for(var i=0;i<numEdges;i++)
		{
			var candidate = node.edges[(index-i+numEdges)%numEdges];
			if( excluded.indexOf(candidate.edge) < 0
				&& dist(candidate.end()) < dist(node) )
			{
				return candidate;
			}
		}
		return null;
	}
	// f is the face on the left of base; incoming is an oriented edge
	// ending at B with respect to which leftmost is understood at B.
	function decompose(base,incoming)
	{
		excluded.push(base.edge);
		var f = base.left(), degree = f.edges.length;
		var index = tree.faces.length;
		var entry = {m: degree/2, word: [], children: [], face: f, corners: []};
		tree.faces.push(entry);
		// sides[j]: side from V_j to V_{j-1}, with f on its left
		var side = base.prev();
		var arriving = incoming;
		for(var j=1;j<degree;j++)
		{
			var from = side.end(), to = side.start(); // V_{j-1}, V_j
			entry.corners.push(side.next());
			var step = side.reverse(); // from V_{j-1} to V_j
			if( dist(to) > dist(from) )
			{
				entry.word.push("d");
				entry.children.push(null);
			} else
			{
				// empty if the leftmost geodesic from V_{j-1} starts
				// with this very side
				var first = firstStep(arriving);
				if( first !== null && first.isEqual(step) )
				{
					entry.word.push("e");
					entry.children.push(null);
				} else
				{
					entry.word.push("a");
					entry.children.push(tree.faces.length);
					decompose(step,arriving);
				}
			}
			arriving = step;
			side = side.prev();
		}
		entry.corners.push(base.next());
		excluded.pop();
		return index;
	}
	decompose(base,base.reverse());
	return tree;
}
