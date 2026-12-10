## Disclaimer

This small fork of Timothy Budd's project is (for now) for exploration purposes,
adding a few personal tools to [the editor](https://hugo-manet.github.io/planarmap.js/examples/editor.html),
and (starting to) implement slice decompositions in this context.

### What the editor of this fork adds

Everything below is in [the editor](https://hugo-manet.github.io/planarmap.js/examples/editor.html).

- **Random map...** (list of examples): a uniform random pointed planar map with a given number of
  edges, built step by step (random tree, inverse Schaeffer bijection, Tutte's bijection).
- **T**, with one edge (the base) and one node (the apex) selected: marks the leftmost geodesic from
  the base to the apex and labels the nodes by their distance to the apex. **Shift+T** also cuts the
  map open along it, into a slice. **K** closes the slice again.
- **O**: makes the selected face the outer face.
- Panel **Random b-slice**: a uniform random slice with prescribed face degrees, of girth at least 2b
  and whose cycles of length 2b are faces (b = 0: any bipartite slice), optionally without vertex of
  degree one ("tight"). The slice is glued from one proximity profile per face and the arrow trees
  that connect them, following [this article](https://escholarship.org/uc/item/4qn653r2).
- The profiles are shown at the bottom of the page, in the colours of the faces. A click on a joint of
  a profile exchanges the two steps around it and glues the slice again. The purple layer over the
  map is the decorated tree (arrow trees, twigs, leaflets); it can be switched off in the panel.
- After Shift+T in a bipartite map, the opened slice is decomposed into its profiles (b = 0 only).
- Panel **Force layout**: shorter edges far from the outer face, slice kept upright (apex on top),
  cap on the number of updates per second.

Status: a draft. The combinatorics is tested without the drawing (uniformity on small cases,
irreducibility, round trip between gluing and decomposition for b = 0); the editor itself has only
been run in headless Chrome.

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
