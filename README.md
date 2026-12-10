## Disclaimer

This is a small fork of Timothy Budd's project,
adding a few personal tools to [the editor](https://hugo-manet.github.io/planarmap.js/examples/editor.html),
implementing slice decompositions,
and a uniform map generator with prescribed degrees.

### What the editor of this fork adds

Everything below is in [the editor](https://hugo-manet.github.io/planarmap.js/examples/editor.html).

**Basic tools.**

- *Random map...* (list of examples): a uniform random pointed planar map with a given number of
  edges, built step by step (random tree, inverse Schaeffer bijection, Tutte's bijection).
- **O**: makes the selected face the outer face.
- **B**: adds a joint to the selected edge (or to the edge of the selected corner) and bends it
  towards the side that relieves the layout, to help an edge which is stuck.
- Panel *Force layout*: shorter edges far from the outer face, *Upright* (on by default: slices are drawn
  apex on top, base at the bottom), cap on the number of updates per second, with a load indicator in the
  bottom right corner.


**Slices of a map.**

- **T**, with one edge or one corner (the base) and one node (the apex) selected: marks the leftmost geodesic from
  the base to the apex and labels the nodes by their distance to the apex.
- **Shift+T** also cuts the map open along it, into a slice. The slice is then decomposed
  into its proximity profiles, shown at the bottom of the page (b = 0 only; a side between two nodes
  at the same distance is a horizontal step). When both ends of the base are at the same distance from
  the apex, there is a slice on each side of the base. Try it on a *Random map...* or on the example
  *Quadrangulation*.
- **K** closes the slice again (not when both ends of the base are at the same distance).

**Random slices.** The panel *Random b-slice* draws a uniform random bipartite slice (ie rooted pointed map),
with prescribed face degrees, following [this article](https://escholarship.org/uc/item/4qn653r2).

- Type the degrees of the inner faces (even numbers separated by commas), choose b and press Enter or
  *Generate*. The slice has *girth* at least 2b (set b=0 for unconstrained maps),
  and its cycles of length 2b are faces. With *tight*, it has no vertex of degree one
  (except possibly the apex, once the slice is closed).
- The slice is glued from one proximity profile per face and the arrow trees that connect them. The
  nodes are labelled by their distance to the apex.
- The profiles are shown at the bottom of the page, in the colours of the faces: a dashed step is a
  trivial slice, a thin up step an empty slice, a thick up step carries a slice. Hovering a joint of a
  profile highlights in the map the two sides of the face that a click would exchange; the click
  exchanges them and glues the slice again, the rest of the tree being unchanged.
- *show arrow tree* draws the decorated tree over the map, with the conventions of the article:
  orange edges with one chevron per arrow, a circle with its half-degree for each face, blue leaflets,
  dark red twigs, white squares on the edges.

# Planarmap.js

Planamap.js is a (very preliminary) javascript library that allows 
for easy interaction with planar maps (= embedded planar graphs) in
the browser. It allows users/scripts to change the combinatorics of 
a planar map, while the embedding is automatically updated using a 
force-driven layout algorithm.

Check out some examples here:
* Peeling process of a uniform infinite planar triangulation: 
(http://hef.ru.nl/~tbudd/planarmap/examples/peeling.html)
* Schaeffer's bijection between labeled trees and quadrangulations:
(http://hef.ru.nl/~tbudd/planarmap/examples/schaefferbijection.html)

## Planar map editor

So far the main application is a planar map editor, which 
allows loading and saving of planar maps in SVG or JSON format. Try the
editor here: (http://hef.ru.nl/~tbudd/planarmap/examples/editor.html)

Any comments, suggestions, contributions are more than welcome.

## Dependencies

* [d3.js](http://d3js.org): Planarmap.js was modeled in the spirit of D3.js and
D3.js is used to interact with the DOM.

The editor currently relies on:
* [SVG Crowbar](https://github.com/NYTimes/svg-crowbar): Allows saving to
SVG, e.g. for editing in [Inkscape](inkscape.org).
* [mcColorPicker](http://www.menucool.com/color-picker): color picker
* [css-toggle-switch](https://github.com/ghinda/css-toggle-switch): toggle switch

## License

MIT license: free to reuse. If used in an academic context, attribution
(to [Timothy Budd](http://hef.ru.nl/~tbudd/)) would be appreciated but is not 
mandatory.
