package student

import "testing"

func TestConfigurePolicyVersion(t *testing.T) {
	service := NewService(nil, nil)
	if service.policyVersion != unpublishedPolicyVersion {
		t.Fatalf("default policy version = %q, want %q", service.policyVersion, unpublishedPolicyVersion)
	}
	if err := service.ConfigurePolicyVersion(" 2027-01-05 "); err != nil {
		t.Fatalf("configure policy version: %v", err)
	}
	if service.policyVersion != "2027-01-05" {
		t.Fatalf("policy version = %q, want 2027-01-05", service.policyVersion)
	}
	for _, invalid := range []string{"on", "true", "2027-1-5", "2027-02-30"} {
		if err := service.ConfigurePolicyVersion(invalid); err == nil {
			t.Errorf("policy version %q was accepted", invalid)
		}
	}
	if service.policyVersion != "2027-01-05" {
		t.Fatalf("an invalid value changed the policy version to %q", service.policyVersion)
	}
	if err := service.ConfigurePolicyVersion(""); err != nil || service.policyVersion != unpublishedPolicyVersion {
		t.Fatalf("empty value: version = %q, error = %v", service.policyVersion, err)
	}
}
