package connectors

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"testing"

	"github.com/polcortadellas/AREA/server/internal/node"
)

const spanishCatalogue = "../../../shared/src/i18n/locales/es/catalogue.json"

type nodeTranslation struct {
	Name        string            `json:"name"`
	Description string            `json:"description"`
	Inputs      map[string]string `json:"inputs"`
	Outputs     map[string]string `json:"outputs"`
}

// The clients translate /about.json with a file of their own. A translation of
// something that does not exist (a typo, a renamed key) is an error. A missing
// one is only logged: a new node works at once, shown in English, and adding it
// must not need a change outside its own file.
func TestSpanishCatalogueMatchesTheNodes(t *testing.T) {
	data, err := os.ReadFile(spanishCatalogue)
	if errors.Is(err, fs.ErrNotExist) {
		t.Skip("shared/ is not here: the server was checked out alone")
	}
	if err != nil {
		t.Fatal(err)
	}
	var es struct {
		Services map[string]struct{ Name, Description string } `json:"services"`
		Nodes    map[string]nodeTranslation                    `json:"nodes"`
		Fields   map[string]string                             `json:"fields"`
	}
	if err := json.Unmarshal(data, &es); err != nil {
		t.Fatal(err)
	}

	// The dummy service is translated too, but may be hidden by default.
	t.Setenv("DUMMY_SERVICE", "true")
	r := node.NewRegistry()
	Register(r, nil)

	labels := map[string]bool{}
	compare := func(where string, translated map[string]string, schema node.Schema) {
		declared := map[string]bool{}
		for _, f := range schema {
			declared[f.Key] = true
			if translated[f.Key] == "" {
				t.Logf("%s.%s is not translated to Spanish", where, f.Key)
			}
		}
		for key := range translated {
			if !declared[key] {
				t.Errorf("%s.%s is translated but does not exist", where, key)
			}
		}
	}

	services, nodes := map[string]bool{}, map[string]bool{}
	for _, s := range r.Services() {
		services[s.Name] = true
		if es.Services[s.Name].Description == "" {
			t.Logf("service %s is not translated to Spanish", s.Name)
		}
		var list []node.Node
		for _, n := range r.Triggers(s.Name) {
			list = append(list, n)
		}
		for _, n := range r.Reactions(s.Name) {
			list = append(list, n)
		}
		for _, n := range list {
			id := n.Metadata().ID()
			nodes[id] = true
			for _, f := range n.InputSchema() {
				labels[f.Key] = true
			}
			tr, ok := es.Nodes[id]
			if !ok {
				t.Logf("node %s is not translated to Spanish", id)
				continue
			}
			if tr.Name == "" || tr.Description == "" {
				t.Errorf("node %s needs a Spanish name and description", id)
			}
			compare(id+" inputs", tr.Inputs, n.InputSchema())
			compare(id+" outputs", tr.Outputs, n.OutputSchema())
		}
	}
	for name := range es.Services {
		if !services[name] {
			t.Errorf("service %s is translated but does not exist", name)
		}
	}
	for id := range es.Nodes {
		if !nodes[id] {
			t.Errorf("node %s is translated but does not exist", id)
		}
	}
	for key := range labels {
		if es.Fields[key] == "" {
			t.Logf("the field label %s is not translated to Spanish", key)
		}
	}
	for key := range es.Fields {
		if !labels[key] {
			t.Errorf("the field label %s is translated but no node has that input", key)
		}
	}
}
