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
//
// b (optional, default 0) is the irreducibility parameter: the slice has
// girth at least 2b and its cycles of length 2b are contours of faces. All
// half-degrees must then be at least b. A face of half-degree m > b has a
// profile from 0 to 2b+1 (m-b-1 down steps), and a face of half-degree b
// ("special") has none: its word is empty. What hangs on an up step "a",
// and what the whole slice is (tree.root), is a 0-slice, described as
//   b = 0   a face index
//   b >= 1  {angle: i}, for b = 1 only: the special face i alone, or
//           {comp: 0, parts: [X]} with X a 2-slice,
// where a 2p-slice, 1 <= p <= b, is
//   p = b   a face index (face of half-degree > b on the left of its base)
//   p < b   {angle: i}, if p = b-1: the special face i alone, or
//           {comp: p, parts: [X_1, ..., X_q]} with X_j a 2p_j-slice,
//           p_1 + ... + p_q = p+1, and the sizes in {comp: p, sizes: [...]}.
// The objects "comp" are the vertices of the arrow trees.
CMap.randomSliceTree = function(halfDegrees,tight,b){
	"use strict";
	b = defaultFor(b,0);
	var n = halfDegrees.length;
	if( halfDegrees.some(function(m){ return m < Math.max(b,1); }) )
	{
		throw "randomSliceTree: a face is too small";
	}
	function conv(u,v)
	{
		var w = [];
		for(var k=0;k<=n;k++)
		{
			var total = 0;
			for(var i=0;i<=k;i++) total += (u[i] || 0) * (v[k-i] || 0);
			w.push(total);
		}
		return w;
	}
	// pick an index with probability proportional to the weights
	function pick(weights)
	{
		var total = 0, last = -1;
		weights.forEach(function(w,i){ if( w > 0 ){ total += w; last = i; } });
		if( last < 0 ) throw "randomSliceTree: no slice with these face degrees";
		var x = Math.random() * total;
		for(var i=0;i<weights.length;i++)
		{
			if( weights[i] > 0 )
			{
				x -= weights[i];
				if( x < 0 ) return i;
			}
		}
		return last;
	}

	// --- arrow trees -----------------------------------------------------
	// G[p][j]: number of shapes of 2p-slices with j leaves, 1 <= p <= b-1,
	// a leaf being a slice of size b-1 to be replaced by a face. C[s][j]:
	// sequences of such shapes of total size s (parts of size <= b-1).
	var G = [], C = [];
	for(var s=0;s<=b;s++)
	{
		C.push([s == 0 ? 1 : 0]);
		G.push([0]);
	}
	for(var j=1;j<=n && b >= 2;j++)
	{
		// contributions with at least two parts only use fewer leaves
		for(var p=b-1;p>=1;p--)
		{
			var total = (p == b-1 && j == 1) ? 1 : 0;
			if( p < b-1 ) total += G[p+1][j]; // single part of size p+1
			for(var k=1;k<=Math.min(p+1,b-1);k++)
			{
				for(var j1=1;j1<j;j1++)
				{
					if( p+1-k >= 1 ) total += G[k][j1] * (C[p+1-k][j-j1] || 0);
				}
			}
			G[p][j] = total;
		}
		for(var s=1;s<=b;s++)
		{
			var total = 0;
			for(var k=1;k<=Math.min(s,b-1);k++)
			{
				for(var j1=1;j1<=j;j1++)
				{
					total += G[k][j1] * (C[s-k][j-j1] || 0);
				}
			}
			C[s][j] = total;
		}
	}
	// A[j]: number of shapes of 0-slices with j leaves
	var A = [0];
	for(var j=1;j<=n;j++)
	{
		A.push(b >= 2 ? G[1][j] : (j == 1 ? 1 : 0));
	}
	// Uniform shape of a 2p-slice with j leaves; the leaves are "null"
	function shape(p,j)
	{
		var options = [], weights = [];
		if( p == b-1 && j == 1 )
		{
			return null;
		}
		if( p < b-1 )
		{
			options.push(null); weights.push(G[p+1][j]); // single part
		}
		for(var k=1;k<=Math.min(p+1,b-1);k++)
		{
			for(var j1=1;j1<j;j1++)
			{
				if( p+1-k >= 1 )
				{
					options.push([k,j1]);
					weights.push(G[k][j1] * (C[p+1-k][j-j1] || 0));
				}
			}
		}
		var choice = options[pick(weights)];
		if( choice === null )
		{
			return {comp: p, sizes: [p+1], parts: [shape(p+1,j)]};
		}
		var rest = sequence(p+1-choice[0],j-choice[1]);
		return {comp: p, sizes: [choice[0]].concat(rest.sizes),
			parts: [shape(choice[0],choice[1])].concat(rest.parts)};
	}
	// Uniform sequence of shapes of total size s with j leaves
	function sequence(s,j)
	{
		if( s == 0 )
		{
			return {sizes: [], parts: []};
		}
		var options = [], weights = [];
		for(var k=1;k<=Math.min(s,b-1);k++)
		{
			for(var j1=1;j1<=j;j1++)
			{
				options.push([k,j1]);
				weights.push(G[k][j1] * (C[s-k][j-j1] || 0));
			}
		}
		var choice = options[pick(weights)];
		var rest = sequence(s-choice[0],j-choice[1]);
		return {sizes: [choice[0]].concat(rest.sizes),
			parts: [shape(choice[0],choice[1])].concat(rest.parts)};
	}

	// --- words of the faces ----------------------------------------------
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
	// powers[t][c]: sequences of t shapes of 0-slices with c leaves in all
	var powers = [[1]];
	for(var t=1;t<=n;t++)
	{
		powers.push(conv(powers[t-1],A));
	}
	// bySlots[i][s][c]: weight of face i with s steps "a" carrying c faces;
	// weight[i][c]: total weight of face i with c faces attached
	var bySlots = halfDegrees.map(function(m){
		var list = [];
		for(var s=0;m > b && s<=Math.min(m+b,n);s++)
		{
			var words = count(m-b-1,m+b-s,s,false);
			list.push(powers[s].map(function(x){ return x * words; }));
		}
		return list;
	});
	var weight = bySlots.map(function(list){
		var w = [];
		for(var c=0;c<=n;c++)
		{
			var total = list.length == 0 && c == 0 ? 1 : 0; // special face
			list.forEach(function(row){ total += row[c] || 0; });
			w.push(total);
		}
		return w;
	});
	// The slice itself is a 0-slice with c0 leaves; a forest of c0 trees on
	// n labelled faces has c0/n times as many orderings as a tree.
	var rootWeight = A.map(function(x,c){ return c * x; });
	if( b == 1 )
	{
		rootWeight[1] = 1;
	}
	// suffix[i][s]: total weight for the faces i, i+1, ... with s children
	var suffix = [];
	suffix[n] = [1];
	for(var i=n-1;i>=0;i--)
	{
		suffix[i] = conv(weight[i],suffix[i+1]);
	}
	var rootCount = pick(rootWeight.map(function(w,c){
		return w * (suffix[0][n-c] || 0);
	}));
	var remaining = n - rootCount;
	var numChildren = halfDegrees.map(function(m,i){
		var c = pick(weight[i].map(function(w,c){
			return c <= remaining ? w * (suffix[i+1][remaining-c] || 0) : 0;
		}));
		remaining -= c;
		return c;
	});
	// A uniform random order of the faces, cut at a place where it is the
	// depth-first order of a forest of rootCount trees (cycle lemma).
	var order = halfDegrees.map(function(m,i){ return i; });
	for(var i=n-1;i>0;i--)
	{
		var j = Math.floor(Math.random()*(i+1));
		var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
	}
	var starts = [];
	for(var r=0;r<n;r++)
	{
		var height = 0, valid = true;
		for(var k=0;k<n-1 && valid;k++)
		{
			height += numChildren[order[(r+k)%n]] - 1;
			valid = height > -rootCount;
		}
		if( valid ) starts.push(r);
	}
	var start = starts[Math.floor(Math.random()*starts.length)];
	order = order.slice(start).concat(order.slice(0,start));

	// --- assembly --------------------------------------------------------
	var faces = halfDegrees.map(function(m){
		return {m: m, word: [], children: []};
	});
	var position = 0;
	// replace the leaves of a shape by the next faces, built in turn
	function fill(node,size)
	{
		if( node === null )
		{
			// a leaf: a slice of size b-1 (of size 0 if b <= 1)
			var f = nextFace();
			if( b == 0 ) return f;
			if( faces[f].m == b ) return {angle: f};
			return {comp: Math.max(b-1,0), sizes: [b], parts: [f]};
		}
		node.parts = node.parts.map(function(part,i){
			return fill(part,node.sizes[i]);
		});
		return node;
	}
	// a uniform 0-slice with j faces at its leaves
	function zeroSlice(j)
	{
		if( b <= 1 )
		{
			return fill(null);
		}
		return fill({comp: 0, sizes: [1], parts: [shape(1,j)]});
	}
	function nextFace()
	{
		var f = order[position++], m = faces[f].m, c = numChildren[f];
		if( m == b && b >= 1 )
		{
			return f; // special face: nothing to choose
		}
		// number of steps "a", then the word, then the faces behind each
		var s = pick(bySlots[f].map(function(row){ return row[c] || 0; }));
		var nd = m-b-1, ne = m+b-s, na = s, afterD = false;
		while( nd + ne + na > 0 )
		{
			var letter = ["d","e","a"][pick([
				nd > 0 ? count(nd-1,ne,na,true) : 0,
				ne > 0 && !(tight && afterD) ? count(nd,ne-1,na,false) : 0,
				na > 0 ? count(nd,ne,na-1,false) : 0])];
			if( letter == "d" ) { nd--; } else if( letter == "e" ) { ne--; } else { na--; }
			afterD = letter == "d";
			faces[f].word.push(letter);
			faces[f].children.push(null);
		}
		var left = c, slotsLeft = s;
		faces[f].word.forEach(function(letter,step){
			if( letter == "a" )
			{
				slotsLeft--;
				var j = pick(A.map(function(x,j){
					return j <= left ? x * (powers[slotsLeft][left-j] || 0) : 0;
				}));
				left -= j;
				faces[f].children[step] = zeroSlice(j);
			}
		});
		return f;
	}
	var root = zeroSlice(rootCount);
	return {b: b, root: root, faces: faces};
}

// The faces at the leaves of a slice of a tree of faces (see above), in order
CMap.sliceTreeLeaves = function(node){
	"use strict";
	if( typeof node == "number" ) return [node];
	if( "angle" in node ) return [node.angle];
	var leaves = [];
	node.parts.forEach(function(part){
		leaves = leaves.concat(CMap.sliceTreeLeaves(part));
	});
	return leaves;
}

// A canonical string for a tree of faces (face labels are ignored unless
// withLabels is true), to compare two trees.
CMap.sliceTreeToString = function(tree,withLabels){
	"use strict";
	function rec(node)
	{
		if( typeof node == "number" )
		{
			var face = tree.faces[node];
			return (withLabels ? node + ":" : "") + "(" + face.word.map(function(letter,step){
				return letter == "a" ? rec(face.children[step]) : letter;
			}).join("") + ")";
		}
		if( "angle" in node )
		{
			return (withLabels ? node.angle + ":" : "") + "[]";
		}
		return "{" + node.comp + ":" + node.parts.map(rec).join(",") + "}";
	}
	return rec(tree.root);
}

// For drawing the arrow trees, sliceFromProfiles also records in each object
// "comp" of the tree a dart of the edge that carries it (edgeDart) and the
// node index of its vertex (primal).
//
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
//
// The sides of the faces are glued by the closing procedure of decorated
// trees: going counterclockwise around the tree, each side "e" (leaflet)
// is matched with the first bud which follows it and is still free, like
// parentheses. There is one bud per side "d", one per step "a" and one per
// face behind a vertex of an arrow tree (the bud stands for the side of the
// face), and two per edge between two vertices of an arrow tree (the two
// sides matched with them are glued together). For b = 0 there is no arrow
// tree and a step "a" is glued directly to the base of its face.
CMap.sliceFromProfiles = function(tree){
	"use strict";
	var b = defaultFor(tree.b,0);
	var twin = [], next = [], prev = [], face = [];
	// Dart first[f]+k is the k-th side of face f counterclockwise, starting
	// with its base; step j of its profile is the side 2m-j, run from V_j
	// to V_{j-1}.
	var first = tree.faces.map(function(f,i){
		var start = next.length;
		for(var k=0;k<2*f.m;k++)
		{
			next.push(start + (k+1)%(2*f.m));
			prev.push(start + (k+2*f.m-1)%(2*f.m));
			twin.push(-1);
			face.push(i);
		}
		return start;
	});
	// the base seen from the outer face
	var outerBase = next.length;
	next.push(-1); prev.push(-1); twin.push(-1); face.push(-1);

	var items = [], bioriented = [], biorientedNodes = [];
	function glue(d1,d2)
	{
		twin[d1] = d2;
		twin[d2] = d1;
	}
	// contour of a face after its base
	function faceContour(f)
	{
		var m = tree.faces[f].m;
		for(var k=1;k<2*m;k++)
		{
			var step = 2*m-k-1; // index in word
			var letter = m == b ? "e" : tree.faces[f].word[step];
			if( letter == "e" )
			{
				items.push({leaflet: first[f]+k});
			} else if( letter == "d" )
			{
				items.push({bud: first[f]+k});
			} else
			{
				zeroSliceContour(first[f]+k,tree.faces[f].children[step]);
			}
		}
	}
	// contour of a 0-slice whose base is the side "side" of its parent
	function zeroSliceContour(side,node)
	{
		if( typeof node == "number" || "angle" in node )
		{
			// b = 0, or the special face for b = 1: glued directly
			var f = typeof node == "number" ? node : node.angle;
			glue(side,first[f]);
			faceContour(f);
			return;
		}
		node.edgeDart = side;
		node.parts.forEach(partContour);
		items.push({bud: side});
	}
	// contour of a slice hanging from a vertex of an arrow tree
	function partContour(node)
	{
		if( typeof node == "number" || "angle" in node )
		{
			var f = typeof node == "number" ? node : node.angle;
			items.push({bud: first[f]});
			faceContour(f);
			return;
		}
		var edge = bioriented.length;
		bioriented.push([]);
		biorientedNodes.push(node);
		items.push({edge: edge});
		node.parts.forEach(partContour);
		items.push({edge: edge});
	}
	zeroSliceContour(outerBase,tree.root);

	var open = [];
	items.forEach(function(item){
		if( "leaflet" in item )
		{
			open.push(item.leaflet);
		} else if( open.length > 0 )
		{
			var side = open.pop();
			if( "bud" in item )
			{
				glue(item.bud,side);
			} else
			{
				bioriented[item.edge].push(side);
			}
		}
	});
	bioriented.forEach(function(sides,edge){
		biorientedNodes[edge].edgeDart = sides[0];
		if( sides.length == 2 )
		{
			glue(sides[0],sides[1]);
		} else if( sides.length == 0 )
		{
			throw "sliceFromProfiles: an edge has no inner face";
		}
	});
	if( twin[outerBase] < 0 )
	{
		throw "sliceFromProfiles: the base has no inner face";
	}
	// outer face: one dart opposite to each side left free
	var numInner = outerBase;
	for(var d=0;d<numInner;d++)
	{
		if( twin[d] < 0 )
		{
			twin[d] = next.length;
			next.push(-1); prev.push(-1); twin.push(d); face.push(-1);
		}
	}
	// the dart which follows an outer dart starts where its twin ends...
	for(var o=outerBase;o<twin.length;o++)
	{
		// turn around the origin of twin[o] until the next free side
		var x = prev[twin[o]];
		while( twin[x] < outerBase )
		{
			x = prev[twin[x]];
		}
		next[o] = twin[x];
		prev[twin[x]] = o;
	}
	var outerCycle = [outerBase];
	while( next[outerCycle[outerCycle.length-1]] != outerBase )
	{
		outerCycle.push(next[outerCycle[outerCycle.length-1]]);
	}
	if( outerCycle.length != twin.length - outerBase )
	{
		throw "sliceFromProfiles: the boundary is not connected";
	}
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
	// vertices of the arrow trees
	function locate(node,parentPrimal)
	{
		if( node === null || typeof node == "number" || "angle" in node )
		{
			return;
		}
		var d = node.edgeDart;
		node.primal = parentPrimal === null || org[d] != parentPrimal ?
			org[d] : org[twin[d]];
		node.parts.forEach(function(part){ locate(part,node.primal); });
	}
	locate(tree.root,null);
	tree.faces.forEach(function(f){
		f.children.forEach(function(child){ locate(child,null); });
	});
	// Around the outer face from the base: the blue boundary up to the
	// apex, one edge longer than the red boundary, which comes back.
	var depth = outerCycle.length/2;
	return {twin: twin, next: next, org: org, face: face, numNodes: numNodes,
		base: twin[outerBase], apex: org[outerCycle[(depth+1)%outerCycle.length]],
		outer: outerBase,
		blue: outerCycle.slice(1,depth+1),
		red: outerCycle.slice(depth+1).reverse().map(function(d){ return twin[d]; }),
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
// apexNode the apex. The map need not be bipartite: a side between two
// nodes at the same distance from the apex gives a letter "h" (horizontal
// step), which always carries a slice. Such trees can be shown but not
// glued back by sliceFromProfiles.
// In the result each face also has a field "face" (the
// CMap.Face) and a field "corners" (the oriented edges of the face starting
// at V_0, ..., V_{2m-1}).
//
// If cutFace is given, the two ends of the base are at the same distance
// from the apex and the map was cut along the leftmost geodesics from both
// of them, cutFace being the face created by the cut: there is a slice on
// each side of the base. Both are decomposed, and tree.root is
// {comp: 0, parts: [first face of one, first face of the other]}.
CMap.sliceProfiles = function(planarmap,base,apexNode,cutFace){
	"use strict";
	var label = "distancefromsliceapex";
	if( !cutFace )
	{
		CMap.graphDistance(planarmap,apexNode,label);
	}
	// Otherwise the distances stored by CMap.slice before the cut are used:
	// the node where the two geodesics merge has been split, so that the
	// distances to apexNode in the cut map are no longer the right ones.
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
			} else if( dist(to) == dist(from) )
			{
				// Not a bipartite map: a horizontal step "h". The slice
				// between the leftmost geodesics from its two ends is
				// never empty, and its profile ends at 0 instead of 1.
				entry.word.push("h");
				entry.children.push(tree.faces.length);
				decompose(step,arriving);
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
	if( !cutFace )
	{
		decompose(base,base.reverse());
		return tree;
	}
	// On each side, the boundary of the slice starts at the end of the base
	// with the side of the cut which leaves from there.
	function along(node)
	{
		return cutFace.edges.filter(function(oe){
			return oe.start() == node;
		})[0].reverse();
	}
	// The other side of the cut at that node belongs to the other slice
	// and must not be used.
	function across(node)
	{
		return cutFace.edges.filter(function(oe){
			return oe.end() == node;
		})[0].edge;
	}
	excluded.push(across(base.start()));
	decompose(base,along(base.start()));
	excluded.pop();
	var second = tree.faces.length;
	excluded.push(across(base.end()));
	decompose(base.reverse(),along(base.end()));
	excluded.pop();
	tree.root = {comp: 0, sizes: [0,0], parts: [0,second]};
	return tree;
}
